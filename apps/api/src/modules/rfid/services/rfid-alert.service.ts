import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { resolveListWindow, buildPageFromWindow } from '../../../common/pagination/paginate.util';
import { RfidAlertType, RfidAlertSeverity } from '@agrotech/shared';
import { NotificationType, NotificationSeverity } from '@prisma/client';
import { NotificationsService } from '../../notifications/notifications.service';

@Injectable()
export class RfidAlertService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  async raise(
    organizationId: string,
    input: {
      type: RfidAlertType;
      severity?: RfidAlertSeverity;
      readerId?: string;
      animalId?: string;
      epc?: string;
      message: string;
      dedupeKey: string;
    },
  ) {
    const severity = input.severity ?? RfidAlertSeverity.WARNING;
    const alert = await this.prisma.rfidAlert.upsert({
      where: { organizationId_dedupeKey: { organizationId, dedupeKey: input.dedupeKey } },
      create: {
        organizationId,
        type: input.type,
        severity,
        readerId: input.readerId,
        animalId: input.animalId,
        epc: input.epc,
        message: input.message,
        dedupeKey: input.dedupeKey,
      },
      update: { message: input.message, severity, resolvedAt: null },
    });

    // Mapear a notificación del ERP
    const notifType: Record<string, NotificationType> = {
      READER_OFFLINE: NotificationType.SYSTEM,
      UNKNOWN_TAG: NotificationType.SYSTEM,
      DUPLICATE: NotificationType.SYSTEM,
      CLONE_SUSPECTED: NotificationType.SYSTEM,
      LOW_BATTERY: NotificationType.SYSTEM,
      MISSING_ANIMAL: NotificationType.SYSTEM,
      ANOMALOUS_MOVEMENT: NotificationType.SYSTEM,
    };
    await this.notifications.upsert({
      organizationId,
      type: notifType[input.type] ?? NotificationType.SYSTEM,
      severity:
        severity === RfidAlertSeverity.CRITICAL
          ? NotificationSeverity.CRITICAL
          : severity === RfidAlertSeverity.INFO
          ? NotificationSeverity.INFO
          : NotificationSeverity.WARNING,
      title: `RFID: ${input.type}`,
      message: input.message,
      animalId: input.animalId,
      dedupeKey: `rfid:${input.dedupeKey}`,
    });

    return alert;
  }

  async resolve(organizationId: string, dedupeKey: string) {
    await this.prisma.rfidAlert.updateMany({
      where: { organizationId, dedupeKey, resolvedAt: null },
      data: { resolvedAt: new Date() },
    });
  }

  async list(organizationId: string, onlyOpen = true, page?: number, limit?: number) {
    // El take previo era 200 → se usa como fallbackTake para preservar el tope anterior.
    const w = resolveListWindow({ page, limit }, 200);
    const where = { organizationId, ...(onlyOpen ? { resolvedAt: null } : {}) };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.rfidAlert.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: w.skip,
        take: w.take,
      }),
      this.prisma.rfidAlert.count({ where }),
    ]);
    return buildPageFromWindow(data, total, w);
  }
}
