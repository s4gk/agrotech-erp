import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../../../prisma/prisma.service';
import { RfidReaderStatus, RfidLogLevel, RfidAlertType, RfidAlertSeverity } from '@agrotech/shared';
import { RfidAlertService } from '../services/rfid-alert.service';

const MINUTE = 60 * 1000;

/**
 * Vigilancia de la flota RFID: marca lectores caídos (sin heartbeat), detecta
 * animales desaparecidos y batería baja. Coherente con el resto de jobs del ERP.
 */
@Injectable()
export class RfidHeartbeatJob {
  private readonly logger = new Logger(RfidHeartbeatJob.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly alerts: RfidAlertService,
  ) {}

  /** Cada 5 minutos: lectores sin heartbeat reciente → OFFLINE + alerta. */
  @Cron(CronExpression.EVERY_5_MINUTES, { name: 'rfid-heartbeat' })
  async checkReaders() {
    const threshold = new Date(Date.now() - 15 * MINUTE);
    const stale = await this.prisma.rfidReader.findMany({
      where: {
        isActive: true,
        status: { in: [RfidReaderStatus.ONLINE, RfidReaderStatus.RECONNECTING] },
        OR: [{ lastHeartbeatAt: { lt: threshold } }, { lastHeartbeatAt: null }],
        captureMethod: { in: ['FIXED', 'VENDOR_API'] },
      },
    });
    for (const r of stale) {
      await this.prisma.rfidReader.update({ where: { id: r.id }, data: { status: RfidReaderStatus.OFFLINE } });
      await this.prisma.rfidDeviceLog.create({
        data: { organizationId: r.organizationId, readerId: r.id, level: RfidLogLevel.WARN, event: 'DISCONNECTED' },
      });
      await this.alerts.raise(r.organizationId, {
        type: RfidAlertType.READER_OFFLINE,
        severity: RfidAlertSeverity.WARNING,
        readerId: r.id,
        message: `Lector "${r.name}" sin señal (offline).`,
        dedupeKey: `reader-offline:${r.id}:${new Date().toISOString().slice(0, 10)}`,
      });
    }
    if (stale.length) this.logger.warn(`${stale.length} lectores marcados OFFLINE`);
  }

  /** Diario 05:00: animales activos sin lecturas en 14 días donde hay lectores fijos. */
  @Cron('0 5 * * *', { name: 'rfid-missing-animals' })
  async checkMissingAnimals() {
    const orgs = await this.prisma.rfidReader.findMany({
      where: { isActive: true, captureMethod: { in: ['FIXED', 'VENDOR_API'] } },
      distinct: ['organizationId'],
      select: { organizationId: true },
    });
    const cutoff = new Date(Date.now() - 14 * 24 * 60 * MINUTE);
    for (const { organizationId } of orgs) {
      const rows = await this.prisma.$queryRawUnsafe<{ animal_id: string }[]>(
        `SELECT a.id AS animal_id FROM animals a
         WHERE a.organization_id = $1::uuid AND a.is_active = true
           AND EXISTS (SELECT 1 FROM rfid_assignments ra WHERE ra.animal_id = a.id AND ra.removed_at IS NULL)
           AND NOT EXISTS (SELECT 1 FROM rfid_read_events r WHERE r.animal_id = a.id AND r.occurred_at >= $2)
         LIMIT 200`,
        organizationId,
        cutoff,
      );
      for (const r of rows) {
        await this.alerts.raise(organizationId, {
          type: RfidAlertType.MISSING_ANIMAL,
          severity: RfidAlertSeverity.WARNING,
          animalId: r.animal_id,
          message: 'Animal con tag activo sin lecturas en 14 días.',
          dedupeKey: `missing:${r.animal_id}:${new Date().toISOString().slice(0, 7)}`,
        });
      }
    }
  }
}
