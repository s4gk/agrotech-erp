import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { BatchEventType, BatchMoveReason, BatchStatus } from '@agrotech/shared';
import { SAFETY_TAKE, resolveListWindow, buildPageFromWindow } from '../../common/pagination/paginate.util';
import { CreateBatchDto, UpdateBatchDto } from './dto/batch.dto';

@Injectable()
export class BatchesService {
  constructor(private readonly prisma: PrismaService) {}

  async create(
    organizationId: string,
    dto: CreateBatchDto,
    createdById?: string,
    client?: Prisma.TransactionClient,
  ) {
    // Crear el lote + su evento CREATED atómicamente (reutiliza tx si se pasa).
    const batch = await this.createBatchCore(organizationId, dto, createdById, client);

    if (dto.animalIds?.length) {
      // intake abre su propia transacción; solo aplica cuando NO estamos anidados.
      await this.intake(organizationId, batch.id, dto.animalIds, undefined, createdById);
    }
    return this.findOne(organizationId, batch.id, client);
  }

  private async createBatchCore(
    organizationId: string,
    dto: CreateBatchDto,
    createdById?: string,
    client?: Prisma.TransactionClient,
  ) {
    const run = async (tx: Prisma.TransactionClient) => {
      // Validar que la finca pertenezca a la organización (integridad multi-tenant).
      const farm = await tx.farm.findFirst({
        where: { id: dto.farmId, organizationId },
        select: { id: true },
      });
      if (!farm) throw new NotFoundException('Finca no encontrada');

      const existing = await tx.animalBatch.findFirst({
        where: { organizationId, code: dto.code },
      });
      if (existing) throw new BadRequestException(`Ya existe un lote con código ${dto.code}`);

      const batch = await tx.animalBatch.create({
        data: {
          organizationId,
          farmId: dto.farmId,
          code: dto.code,
          name: dto.name,
          batchType: dto.batchType,
          paddockId: dto.paddockId,
          targetWeightKg: dto.targetWeightKg,
          targetDate: dto.targetDate ? new Date(dto.targetDate) : null,
          sireId: dto.sireId,
          serviceStart: dto.serviceStart ? new Date(dto.serviceStart) : null,
          serviceEnd: dto.serviceEnd ? new Date(dto.serviceEnd) : null,
          minQuarantineDays: dto.minQuarantineDays,
          releaseDate: dto.releaseDate ? new Date(dto.releaseDate) : null,
          protocol: dto.protocol,
          notes: dto.notes,
          createdById,
        },
      });

      await tx.batchEvent.create({
        data: {
          organizationId,
          batchId: batch.id,
          eventType: BatchEventType.CREATED,
          eventDate: new Date(),
          affectedCount: 0,
          data: { code: batch.code, batchType: batch.batchType },
          createdById,
        },
      });

      return batch;
    };

    if (client) return run(client);
    return this.prisma.$transaction(run);
  }

  async list(
    organizationId: string,
    farmId?: string,
    type?: string,
    status?: string,
    page?: number,
    limit?: number,
  ) {
    // Ventana de lista: con page/limit activa paginación real; sin ellos devuelve
    // hasta SAFETY_TAKE registros en una sola página (comportamiento previo).
    const w = resolveListWindow({ page, limit }, SAFETY_TAKE);
    const where = {
      organizationId,
      ...(farmId && { farmId }),
      ...(type && { batchType: type as any }),
      ...(status && { status: status as any }),
    };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.animalBatch.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        include: { paddock: { select: { name: true } } },
        skip: w.skip,
        take: w.take,
      }),
      this.prisma.animalBatch.count({ where }),
    ]);
    return buildPageFromWindow(data, total, w);
  }

  async findOne(
    organizationId: string,
    batchId: string,
    tx: Prisma.TransactionClient = this.prisma,
  ) {
    const batch = await tx.animalBatch.findFirst({
      where: { id: batchId, organizationId },
      include: {
        paddock: { select: { name: true } },
        sire: { select: { name: true, officialTag: true } },
        memberships: {
          where: { leftAt: null },
          include: {
            animal: {
              select: { id: true, name: true, officialTag: true, privateTag: true, sex: true, currentWeightKg: true },
            },
          },
        },
      },
    });
    if (!batch) throw new NotFoundException('Lote no encontrado');
    return batch;
  }

  async update(organizationId: string, batchId: string, dto: UpdateBatchDto) {
    await this.findOne(organizationId, batchId);
    return this.prisma.animalBatch.update({
      where: { id: batchId },
      data: {
        name: dto.name,
        paddockId: dto.paddockId,
        targetWeightKg: dto.targetWeightKg,
        targetDate: dto.targetDate ? new Date(dto.targetDate) : undefined,
        sireId: dto.sireId,
        serviceStart: dto.serviceStart ? new Date(dto.serviceStart) : undefined,
        serviceEnd: dto.serviceEnd ? new Date(dto.serviceEnd) : undefined,
        minQuarantineDays: dto.minQuarantineDays,
        releaseDate: dto.releaseDate ? new Date(dto.releaseDate) : undefined,
        protocol: dto.protocol,
        notes: dto.notes,
      },
    });
  }

  async close(organizationId: string, batchId: string, createdById?: string) {
    const batch = await this.findOne(organizationId, batchId);
    await this.prisma.batchEvent.create({
      data: {
        organizationId,
        batchId,
        eventType: BatchEventType.CLOSED,
        eventDate: new Date(),
        affectedCount: batch.memberships.length,
        data: {},
        createdById,
      },
    });
    return this.prisma.animalBatch.update({
      where: { id: batchId },
      data: { status: BatchStatus.CLOSED, isActive: false },
    });
  }

  async history(organizationId: string, batchId: string, page?: number, limit?: number) {
    await this.findOne(organizationId, batchId);
    // Sin fallback de take: el comportamiento previo devolvía todos los eventos
    // sin ningún tope explícito, así que se preserva (fallbackTake = undefined).
    const w = resolveListWindow({ page, limit });
    const where = { organizationId, batchId };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.batchEvent.findMany({
        where,
        orderBy: { eventDate: 'desc' },
        skip: w.skip,
        take: w.take,
      }),
      this.prisma.batchEvent.count({ where }),
    ]);
    return buildPageFromWindow(data, total, w);
  }

  /** IDs de animales con membresía activa en el lote. */
  async activeMemberIds(batchId: string): Promise<string[]> {
    const m = await this.prisma.batchMembership.findMany({
      where: { batchId, leftAt: null },
      select: { animalId: true },
    });
    return m.map((x) => x.animalId);
  }

  /** Ingreso de animales al lote (alta). Valida exclusividad operativa. */
  async intake(
    organizationId: string,
    batchId: string,
    animalIds: string[],
    date?: string,
    createdById?: string,
    reason: BatchMoveReason = BatchMoveReason.INTAKE,
  ) {
    const batch = await this.prisma.animalBatch.findFirst({ where: { id: batchId, organizationId } });
    if (!batch) throw new NotFoundException('Lote no encontrado');
    const joinedAt = date ? new Date(date) : new Date();

    await this.prisma.$transaction(async (tx) => {
      for (const animalId of animalIds) {
        // Cerrar cualquier membresía operativa activa previa (invariante: una sola activa)
        await tx.batchMembership.updateMany({
          where: { animalId, organizationId, leftAt: null },
          data: { leftAt: joinedAt, leaveReason: BatchMoveReason.TRANSFER },
        });
        await tx.batchMembership.create({
          data: { organizationId, batchId, animalId, joinedAt, joinReason: reason },
        });
      }
    });

    await this.refreshDenormalized(batchId);
    await this.prisma.batchEvent.create({
      data: {
        organizationId,
        batchId,
        eventType: BatchEventType.INTAKE,
        eventDate: joinedAt,
        affectedCount: animalIds.length,
        data: { animalIds, reason },
        createdById,
      },
    });
    return this.findOne(organizationId, batchId);
  }

  /** Recalcula headCount y avgWeightKg a partir de las membresías activas. */
  async refreshDenormalized(batchId: string, tx: Prisma.TransactionClient = this.prisma) {
    const members = await tx.batchMembership.findMany({
      where: { batchId, leftAt: null },
      include: { animal: { select: { currentWeightKg: true } } },
    });
    const weights = members.map((m) => m.animal.currentWeightKg).filter((w): w is any => w != null);
    const avg = weights.length
      ? +(weights.reduce((s, w) => s + Number(w), 0) / weights.length).toFixed(2)
      : null;
    await tx.animalBatch.update({
      where: { id: batchId },
      data: { headCount: members.length, avgWeightKg: avg },
    });
  }
}
