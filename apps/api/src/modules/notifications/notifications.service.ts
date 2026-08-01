import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, NotificationType, NotificationSeverity } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

export interface CreateNotificationInput {
  organizationId: string;
  userId?: string | null;
  type: NotificationType;
  severity?: NotificationSeverity;
  title: string;
  message: string;
  link?: string | null;
  animalId?: string | null;
  farmId?: string | null;
  dedupeKey?: string | null;
}

@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    organizationId: string,
    params: { unreadOnly?: boolean; page?: number; limit?: number } = {},
  ) {
    const { unreadOnly = false, page = 1, limit = 50 } = params;
    const skip = (page - 1) * limit;

    const where: Prisma.NotificationWhereInput = {
      organizationId,
      ...(unreadOnly ? { isRead: false } : {}),
    };

    const [items, total, unreadCount] = await Promise.all([
      this.prisma.notification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.notification.count({ where }),
      this.prisma.notification.count({
        where: { organizationId, isRead: false },
      }),
    ]);

    return {
      data: items,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
        unreadCount,
      },
    };
  }

  async markRead(id: string, organizationId: string) {
    const notif = await this.prisma.notification.findFirst({
      where: { id, organizationId },
    });
    if (!notif) throw new NotFoundException('Notificación no encontrada');
    if (notif.isRead) return notif;
    return this.prisma.notification.update({
      where: { id },
      data: { isRead: true, readAt: new Date() },
    });
  }

  async markAllRead(organizationId: string) {
    const result = await this.prisma.notification.updateMany({
      where: { organizationId, isRead: false },
      data: { isRead: true, readAt: new Date() },
    });
    return { updated: result.count };
  }

  async upsert(input: CreateNotificationInput) {
    if (input.dedupeKey) {
      return this.prisma.notification.upsert({
        where: {
          organizationId_dedupeKey: {
            organizationId: input.organizationId,
            dedupeKey: input.dedupeKey,
          },
        },
        create: {
          organizationId: input.organizationId,
          userId: input.userId ?? null,
          type: input.type,
          severity: input.severity ?? NotificationSeverity.INFO,
          title: input.title,
          message: input.message,
          link: input.link ?? null,
          animalId: input.animalId ?? null,
          farmId: input.farmId ?? null,
          dedupeKey: input.dedupeKey,
        },
        update: {
          title: input.title,
          message: input.message,
          severity: input.severity ?? NotificationSeverity.INFO,
        },
      });
    }
    return this.prisma.notification.create({
      data: {
        organizationId: input.organizationId,
        userId: input.userId ?? null,
        type: input.type,
        severity: input.severity ?? NotificationSeverity.INFO,
        title: input.title,
        message: input.message,
        link: input.link ?? null,
        animalId: input.animalId ?? null,
        farmId: input.farmId ?? null,
      },
    });
  }
}
