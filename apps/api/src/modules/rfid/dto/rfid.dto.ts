import {
  IsBoolean,
  IsUUID, IsEnum, IsOptional, IsString, IsNumber, IsInt, IsArray, IsDateString,
  ValidateNested, Min, IsObject,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  RfidTagType, RfidTagClass, RfidVendor, RfidCaptureMethod, RfidMountType,
  RfidLocationPurpose, RfidOperation, RfidAssignmentEndReason,
} from '@agrotech/shared';

export class ResolveDto {
  @ApiProperty({ example: '840003456789123' }) @IsString() epc!: string;
}

export class AssignTagDto {
  @ApiProperty({ example: '840003456789123' }) @IsString() epc!: string;
  @ApiProperty() @IsUUID() animalId!: string;
  @ApiProperty({ enum: RfidTagType }) @IsEnum(RfidTagType) tagType!: RfidTagType;
  @ApiPropertyOptional({ enum: RfidTagClass }) @IsOptional() @IsEnum(RfidTagClass) tagClass?: RfidTagClass;
  @ApiPropertyOptional() @IsOptional() @IsString() protocol?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() manufacturer?: string;
  @ApiPropertyOptional({
    description:
      'Mover la chapeta desde el animal que la tenga puesta. Sin esto, asignar ' +
      'un EPC ya en uso se rechaza en vez de trasladarlo en silencio.',
  })
  @IsOptional() @IsBoolean() reassign?: boolean;
}

export class RemoveTagDto {
  @ApiProperty({ enum: RfidAssignmentEndReason }) @IsEnum(RfidAssignmentEndReason) reason!: RfidAssignmentEndReason;
}

export class ReplaceTagDto extends AssignTagDto {}

export class IngestReadDto {
  @ApiProperty({ example: '840003456789123' }) @IsString() epc!: string;
  @ApiPropertyOptional() @IsOptional() @IsString() rawValue?: string;
  @ApiPropertyOptional({ description: 'UUID cliente para idempotencia/offline' })
  @IsOptional() @IsString() clientReadId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() readerId?: string;
  @ApiProperty({ enum: RfidCaptureMethod }) @IsEnum(RfidCaptureMethod) source!: RfidCaptureMethod;
  @ApiPropertyOptional() @IsOptional() @IsDateString() occurredAt?: string;
  @ApiPropertyOptional({ enum: RfidOperation }) @IsOptional() @IsEnum(RfidOperation) operation?: RfidOperation;
  @ApiPropertyOptional({ type: Object }) @IsOptional() @IsObject() telemetry?: Record<string, unknown>;
  @ApiPropertyOptional({ description: 'Peso si la lectura viene de báscula' })
  @IsOptional() @IsNumber() @Min(0) weightKg?: number;
  @ApiPropertyOptional() @IsOptional() @IsString() deviceId?: string;
}

export class BatchReadsDto {
  @ApiProperty({ type: [IngestReadDto] })
  @IsArray() @ValidateNested({ each: true }) @Type(() => IngestReadDto)
  reads!: IngestReadDto[];
}

export class CreateReaderDto {
  @ApiProperty() @IsString() name!: string;
  @ApiProperty({ enum: RfidVendor }) @IsEnum(RfidVendor) vendor!: RfidVendor;
  @ApiProperty({ enum: RfidCaptureMethod }) @IsEnum(RfidCaptureMethod) captureMethod!: RfidCaptureMethod;
  @ApiProperty({ enum: RfidMountType }) @IsEnum(RfidMountType) mountType!: RfidMountType;
  @ApiPropertyOptional() @IsOptional() @IsUUID() locationId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() groupId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() serialNumber?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() scaleId?: string;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) debounceSeconds?: number;
  @ApiPropertyOptional({ type: Object }) @IsOptional() @IsObject() vendorConfig?: Record<string, unknown>;
}

export class CreateLocationDto {
  @ApiProperty() @IsUUID() farmId!: string;
  @ApiProperty() @IsString() name!: string;
  @ApiProperty({ enum: RfidLocationPurpose }) @IsEnum(RfidLocationPurpose) purpose!: RfidLocationPurpose;
  @ApiPropertyOptional() @IsOptional() @IsUUID() paddockId?: string;
  @ApiPropertyOptional() @IsOptional() @IsNumber() latitude?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() longitude?: number;
}

/**
 * Cuerpo opcional del heartbeat de un lector. Se persiste como `detail` en el
 * log de dispositivo (sólo cuando el lector reconecta). Campos abiertos pero
 * acotados: identificación de firmware/estado + telemetría libre superficial.
 */
export class HeartbeatDto {
  @ApiPropertyOptional() @IsOptional() @IsString() firmware?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() status?: string;
  @ApiPropertyOptional() @IsOptional() @IsNumber() uptimeSeconds?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() rssi?: number;
  @ApiPropertyOptional() @IsOptional() @IsString() ip?: string;
  @ApiPropertyOptional({ type: Object }) @IsOptional() @IsObject() telemetry?: Record<string, unknown>;
}

/**
 * Parámetros de ruta del webhook de fabricante. El `vendor` se valida contra el
 * enum conocido (evita basura en la ruta); el body en sí es heterogéneo por
 * fabricante (Zebra usa `data`, Gallagher `sessions`, Allflex `readings`,
 * Datamars `tags`, o un array suelto) y lo normaliza el adaptador, por eso NO se
 * fuerza por el whitelist global — ver WEBHOOK_VALIDATION_PIPE en el controller.
 */
export class WebhookParamsDto {
  @ApiProperty({ enum: RfidVendor }) @IsEnum(RfidVendor) vendor!: RfidVendor;
  @ApiProperty() @IsUUID() readerId!: string;
}
