import { IsUUID, IsEnum, IsOptional, IsString, IsDateString, IsObject } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AnimalEventType, EventSource } from '@agrotech/shared';

export class AppendEventDto {
  @ApiProperty() @IsUUID() animalId!: string;

  @ApiProperty({ enum: AnimalEventType }) @IsEnum(AnimalEventType) eventType!: AnimalEventType;

  @ApiPropertyOptional({ example: '2026-06-01T06:00:00Z' })
  @IsOptional() @IsDateString() occurredAt?: string;

  @ApiPropertyOptional({ type: Object })
  @IsOptional() @IsObject() data?: Record<string, unknown>;

  @ApiPropertyOptional() @IsOptional() @IsString() notes?: string;

  @ApiPropertyOptional({ enum: EventSource })
  @IsOptional() @IsEnum(EventSource) source?: EventSource;

  @ApiPropertyOptional() @IsOptional() @IsString() deviceId?: string;

  @ApiPropertyOptional() @IsOptional() @IsUUID() correlationId?: string;

  @ApiPropertyOptional({ description: 'Idempotencia (sync offline)' })
  @IsOptional() @IsString() idempotencyKey?: string;
}

export class CorrectEventDto {
  @ApiProperty({ example: 'Peso mal digitado' }) @IsString() reason!: string;
  @ApiPropertyOptional({ type: Object })
  @IsOptional() @IsObject() corrected?: Record<string, unknown>;
}
