import { IsUUID, IsEnum, IsDateString, IsOptional, IsString, IsBoolean } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export enum ReproductiveEventType {
  HEAT = 'HEAT',
  INSEMINATION = 'INSEMINATION',
  NATURAL_MATING = 'NATURAL_MATING',
  PREGNANCY_DIAGNOSIS = 'PREGNANCY_DIAGNOSIS',
  BIRTH = 'BIRTH',
  DRYING = 'DRYING',
}

export class CreateReproductiveEventDto {
  @ApiProperty()
  @IsUUID()
  animalId!: string;

  @ApiProperty({ enum: ReproductiveEventType })
  @IsEnum(ReproductiveEventType)
  eventType!: ReproductiveEventType;

  @ApiProperty({ example: '2026-03-15' })
  @IsDateString()
  eventDate!: string;

  // Inseminación / monta
  @ApiProperty({ required: false, description: 'ID del toro o pajilla usada' })
  @IsOptional() @IsString()
  sireReference?: string;

  @ApiProperty({ required: false })
  @IsOptional() @IsString()
  technician?: string;

  // Diagnóstico de gestación
  @ApiProperty({ required: false })
  @IsOptional() @IsBoolean()
  pregnancyConfirmed?: boolean;

  @ApiProperty({ required: false, description: 'Método: palpación o ecografía' })
  @IsOptional() @IsString()
  diagnosisMethod?: string;

  // Parto
  @ApiProperty({ required: false })
  @IsOptional() @IsString()
  birthType?: string; // normal, distócico

  @ApiProperty({ required: false, description: 'Número de crías nacidas' })
  @IsOptional()
  calves?: Array<{ sex: string; weightKg?: number; alive: boolean }>;

  @ApiProperty({ required: false })
  @IsOptional() @IsString()
  notes?: string;
}
