import { ApiProperty } from '@nestjs/swagger';
import { NotificationType, NotificationSeverity } from '@prisma/client';

/**
 * DTOs de respuesta (contrato Swagger) del módulo Notifications. Espeja los
 * campos escalares del modelo Prisma `Notification` y modela las respuestas
 * compuestas (lista paginada, mark-all-read, recompute). NO altera el runtime.
 */

// ─── Entidad Notification ────────────────────────────────────────────────────

export class NotificationResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  organizationId!: string;

  @ApiProperty({ required: false, nullable: true, format: 'uuid' })
  userId?: string | null;

  @ApiProperty({ enum: NotificationType })
  type!: NotificationType;

  @ApiProperty({ enum: NotificationSeverity })
  severity!: NotificationSeverity;

  @ApiProperty()
  title!: string;

  @ApiProperty()
  message!: string;

  @ApiProperty({ required: false, nullable: true })
  link?: string | null;

  @ApiProperty({ required: false, nullable: true, format: 'uuid' })
  animalId?: string | null;

  @ApiProperty({ required: false, nullable: true, format: 'uuid' })
  farmId?: string | null;

  @ApiProperty({ required: false, nullable: true })
  dedupeKey?: string | null;

  @ApiProperty()
  isRead!: boolean;

  @ApiProperty({ required: false, nullable: true, format: 'date-time' })
  readAt?: Date | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: Date;
}

// ─── Meta de paginación (lista) ──────────────────────────────────────────────

export class NotificationMetaDto {
  @ApiProperty()
  total!: number;

  @ApiProperty()
  page!: number;

  @ApiProperty()
  limit!: number;

  @ApiProperty()
  totalPages!: number;

  @ApiProperty()
  unreadCount!: number;
}

// ─── Respuesta paginada de lista ─────────────────────────────────────────────

export class NotificationListResponseDto {
  @ApiProperty({ type: () => NotificationResponseDto, isArray: true })
  data!: NotificationResponseDto[];

  @ApiProperty({ type: () => NotificationMetaDto })
  meta!: NotificationMetaDto;
}

// ─── PATCH /notifications/read-all ──────────────────────────────────────────

export class MarkAllReadResponseDto {
  @ApiProperty({ description: 'Número de notificaciones marcadas como leídas' })
  updated!: number;
}

// ─── POST /notifications/recompute — sub-objeto por generador ────────────────

export class RecomputeGeneralProcessedDto {
  @ApiProperty()
  withholdings!: number;

  @ApiProperty()
  services!: number;

  @ApiProperty()
  pregnantFemales!: number;

  @ApiProperty()
  heats!: number;

  @ApiProperty()
  lowStockSupplies!: number;

  @ApiProperty()
  paddockAlerts!: number;

  @ApiProperty()
  overdueTasks!: number;
}

export class RecomputeGeneralDto {
  @ApiProperty({ format: 'uuid' })
  organizationId!: string;

  @ApiProperty({ type: () => RecomputeGeneralProcessedDto })
  processed!: RecomputeGeneralProcessedDto;

  @ApiProperty()
  generated!: number;
}

export class RecomputeMilkBatchDto {
  @ApiProperty({ format: 'uuid' })
  organizationId!: string;

  @ApiProperty()
  generated!: number;
}

// ─── POST /notifications/recompute ──────────────────────────────────────────

export class RecomputeResponseDto {
  @ApiProperty({ type: () => RecomputeGeneralDto })
  general!: RecomputeGeneralDto;

  @ApiProperty({ type: () => RecomputeMilkBatchDto })
  milkBatch!: RecomputeMilkBatchDto;
}
