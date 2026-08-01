import { ApiProperty } from '@nestjs/swagger';
import { MilkingShift, MilkingMethod, MilkingSessionStatus, MilkDiscardReason } from '@agrotech/shared';

/**
 * Sub-DTO: animal resumido incluido en cada registro de producción
 * cuando se obtiene el detalle de una sesión.
 */
export class SessionRecordAnimalDto {
  @ApiProperty({ required: false, nullable: true })
  name?: string | null;

  @ApiProperty({ required: false, nullable: true })
  officialTag?: string | null;

  @ApiProperty({ required: false, nullable: true })
  privateTag?: string | null;
}

/**
 * Sub-DTO: registro de producción individual dentro de una sesión de ordeño.
 */
export class MilkYieldRecordResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  organizationId!: string;

  @ApiProperty({ format: 'uuid' })
  sessionId!: string;

  @ApiProperty({ format: 'uuid' })
  animalId!: string;

  @ApiProperty({ required: false, nullable: true, format: 'uuid' })
  lactationId?: string | null;

  @ApiProperty({ required: false, nullable: true, format: 'uuid' })
  milkerId?: string | null;

  @ApiProperty({ type: Number, description: 'Litros producidos' })
  liters!: number;

  @ApiProperty({ required: false, nullable: true, description: 'Días en leche (DIM)' })
  dim?: number | null;

  @ApiProperty({ required: false, nullable: true, type: Number })
  conductivity?: number | null;

  @ApiProperty({ required: false, nullable: true, type: Number, description: 'Temperatura °C' })
  temperatureC?: number | null;

  @ApiProperty()
  flagged!: boolean;

  @ApiProperty({ required: false, nullable: true, enum: MilkDiscardReason })
  discardReason?: MilkDiscardReason | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ required: false, nullable: true, type: () => SessionRecordAnimalDto })
  animal?: SessionRecordAnimalDto | null;
}

/**
 * Sub-DTO: ordeñador resumido incluido en la sesión de ordeño.
 */
export class SessionMilkerDto {
  @ApiProperty({ required: false, nullable: true })
  fullName?: string | null;
}

/**
 * Forma de respuesta de una sesión de ordeño con sus registros y ordeñador
 * (resultado del endpoint GET /milk/sessions/:id).
 */
export class MilkingSessionDetailResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  organizationId!: string;

  @ApiProperty({ format: 'uuid' })
  farmId!: string;

  @ApiProperty({ format: 'date-time' })
  sessionDate!: Date;

  @ApiProperty({ enum: MilkingShift })
  shift!: MilkingShift;

  @ApiProperty({ required: false, nullable: true, format: 'date-time' })
  startedAt?: Date | null;

  @ApiProperty({ required: false, nullable: true, format: 'date-time' })
  endedAt?: Date | null;

  @ApiProperty({ required: false, nullable: true, format: 'uuid' })
  milkerId?: string | null;

  @ApiProperty({ enum: MilkingMethod })
  method!: MilkingMethod;

  @ApiProperty({ required: false, nullable: true })
  cowsMilked?: number | null;

  @ApiProperty({ required: false, nullable: true, type: Number })
  totalLiters?: number | null;

  @ApiProperty({ required: false, nullable: true })
  notes?: string | null;

  @ApiProperty({ enum: MilkingSessionStatus })
  status!: MilkingSessionStatus;

  @ApiProperty({ required: false, nullable: true, format: 'uuid' })
  createdById?: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: Date;

  @ApiProperty({ type: () => MilkYieldRecordResponseDto, isArray: true })
  records!: MilkYieldRecordResponseDto[];

  @ApiProperty({ required: false, nullable: true, type: () => SessionMilkerDto })
  milker?: SessionMilkerDto | null;
}
