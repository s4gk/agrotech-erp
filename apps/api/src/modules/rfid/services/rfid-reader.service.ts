import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type Redis from 'ioredis';
import { PrismaService } from '../../../prisma/prisma.service';
import { resolveListWindow, buildPageFromWindow } from '../../../common/pagination/paginate.util';
import { REDIS_CLIENT } from '../../../config/redis.module';
import { RfidReaderStatus, RfidLogLevel, RfidCaptureMethod, RfidOperation } from '@agrotech/shared';
import { RfidAdapterRegistry } from '../adapters/vendor-adapters';
import { RfidIngestService } from './rfid-ingest.service';

@Injectable()
export class RfidReaderService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
    private readonly registry: RfidAdapterRegistry,
    private readonly ingest: RfidIngestService,
  ) {}

  createReader(organizationId: string, dto: any) {
    return this.prisma.rfidReader.create({ data: { organizationId, ...dto } });
  }

  async listReaders(organizationId: string, page?: number, limit?: number) {
    // Sin take previo → fallbackTake = undefined: devolvía todos los lectores
    // sin tope explícito, se preserva ese comportamiento.
    const w = resolveListWindow({ page, limit });
    const where = { organizationId };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.rfidReader.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        include: { location: { select: { name: true, purpose: true, farmId: true } } },
        skip: w.skip,
        take: w.take,
      }),
      this.prisma.rfidReader.count({ where }),
    ]);
    return buildPageFromWindow(data, total, w);
  }

  createLocation(organizationId: string, dto: any) {
    return this.prisma.rfidReaderLocation.create({ data: { organizationId, ...dto } });
  }

  createGroup(organizationId: string, dto: any) {
    return this.prisma.rfidReaderGroup.create({ data: { organizationId, ...dto } });
  }

  /** Heartbeat de un lector → ONLINE + log; resuelve alerta de desconexión. */
  async heartbeat(organizationId: string, readerId: string, detail?: any) {
    const reader = await this.prisma.rfidReader.findFirst({ where: { id: readerId, organizationId } });
    if (!reader) throw new NotFoundException('Lector no encontrado');
    const now = new Date();
    await this.prisma.rfidReader.update({
      where: { id: readerId },
      data: { lastHeartbeatAt: now, status: RfidReaderStatus.ONLINE },
    });
    await this.redis.set(`rfid:reader:hb:${readerId}`, now.toISOString(), 'EX', 3600).catch(() => undefined);
    if (reader.status !== RfidReaderStatus.ONLINE) {
      await this.prisma.rfidDeviceLog.create({
        data: { organizationId, readerId, level: RfidLogLevel.INFO, event: 'RECONNECTED', detail },
      });
    }
    return { ok: true, status: RfidReaderStatus.ONLINE };
  }

  /** Procesa un webhook de fabricante: normaliza con el adaptador y mete cada lectura al pipeline. */
  async processWebhook(
    organizationId: string,
    vendor: string,
    readerId: string,
    headers: Record<string, string>,
    body: unknown,
  ) {
    const reader = await this.prisma.rfidReader.findFirst({ where: { id: readerId, organizationId } });
    if (!reader) throw new NotFoundException('Lector no encontrado');

    const adapter = this.registry.get(vendor);
    const reads = adapter.parseWebhook?.(headers, body) ?? [];
    await this.heartbeat(organizationId, readerId, { source: 'webhook', count: reads.length });

    const ingestInputs = reads.map((r) => ({
      epc: r.epc || r.rawValue,
      rawValue: r.rawValue,
      clientReadId: r.clientReadId,
      readerId,
      source: RfidCaptureMethod.VENDOR_API,
      occurredAt: r.occurredAt,
      operation: reader.mountType === 'SCALE' ? RfidOperation.WEIGHING : RfidOperation.INVENTORY,
      telemetry: r.telemetry as Record<string, unknown>,
      weightKg: (body as any)?.weightKg,
    }));
    return this.ingest.ingestBatch(organizationId, ingestInputs);
  }
}
