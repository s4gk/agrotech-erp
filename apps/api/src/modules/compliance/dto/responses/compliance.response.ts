import { ApiProperty } from '@nestjs/swagger';
import { MovementGuideStatus } from '@prisma/client';
import { PageMetaDto } from '../../../../common/pagination/page-meta.dto';

/**
 * DTOs de respuesta (contrato Swagger) del módulo Compliance. Modelan los objetos
 * devueltos por los endpoints de exportación SINIGÁN, reportes ICA de vacunación
 * y guías de movilización (GSMI). NO alteran el runtime.
 */

// ─── SINIGÁN ──────────────────────────────────────────────────────────────────

export class SiniganMetaResponseDto {
  @ApiProperty({ required: false, nullable: true })
  organization!: string | null;

  @ApiProperty({ required: false, nullable: true })
  nit!: string | null;

  @ApiProperty({ description: 'Fecha de corte (YYYY-MM-DD)' })
  cutoffDate!: string;

  @ApiProperty()
  totalAnimals!: number;

  @ApiProperty({ description: 'ISO 8601' })
  generatedAt!: string;
}

export class SiniganRowResponseDto {
  @ApiProperty()
  chapeta_oficial!: string;

  @ApiProperty()
  chapeta_particular!: string;

  @ApiProperty()
  raza!: string;

  @ApiProperty({ description: 'H = Hembra, M = Macho' })
  sexo!: string;

  @ApiProperty({ description: 'YYYY-MM-DD' })
  fecha_nacimiento!: string;

  @ApiProperty()
  propietario!: string;

  @ApiProperty()
  nit!: string;

  @ApiProperty()
  finca!: string;

  @ApiProperty()
  municipio!: string;

  @ApiProperty()
  departamento!: string;

  @ApiProperty()
  color!: string;

  @ApiProperty()
  marca!: string;
}

export class SiniganResponseDto {
  @ApiProperty({ type: () => SiniganMetaResponseDto })
  meta!: SiniganMetaResponseDto;

  @ApiProperty({ description: 'CSV listo para importar en SINIGÁN/SISTRACE' })
  csv!: string;

  @ApiProperty({ type: () => SiniganRowResponseDto, isArray: true })
  rows!: SiniganRowResponseDto[];
}

// ─── Reporte de vacunación ICA ────────────────────────────────────────────────

export class VaccinationReportMetaResponseDto {
  @ApiProperty({ required: false, nullable: true })
  vaccine!: string | null;

  @ApiProperty({ required: false, nullable: true })
  from!: string | null;

  @ApiProperty({ required: false, nullable: true })
  to!: string | null;

  @ApiProperty()
  totalRecords!: number;

  @ApiProperty()
  generatedAt!: string;
}

export class VaccinationReportRowResponseDto {
  @ApiProperty()
  chapeta!: string;

  @ApiProperty({ description: 'H = Hembra, M = Macho' })
  sexo!: string;

  @ApiProperty()
  vacuna!: string;

  @ApiProperty()
  lote_biologico!: string;

  @ApiProperty({ description: 'Dosis en ml (vacío si no se registró)' })
  dosis_ml!: string;

  @ApiProperty()
  via!: string;

  @ApiProperty({ description: 'YYYY-MM-DD' })
  fecha!: string;

  @ApiProperty()
  operario!: string;

  @ApiProperty()
  finca!: string;

  @ApiProperty()
  municipio!: string;
}

export class VaccinationReportResponseDto {
  @ApiProperty({ type: () => VaccinationReportMetaResponseDto })
  meta!: VaccinationReportMetaResponseDto;

  @ApiProperty({ description: 'CSV listo para reportes ICA' })
  csv!: string;

  @ApiProperty({ type: () => VaccinationReportRowResponseDto, isArray: true })
  rows!: VaccinationReportRowResponseDto[];
}

// ─── Guías de Movilización (GSMI) ────────────────────────────────────────────

export class MovementGuideResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  organizationId!: string;

  @ApiProperty()
  guideNumber!: string;

  @ApiProperty({ format: 'date-time' })
  guideDate!: Date;

  @ApiProperty({ format: 'uuid' })
  originFarmId!: string;

  @ApiProperty()
  destinationName!: string;

  @ApiProperty({ required: false, nullable: true })
  destinationCity!: string | null;

  @ApiProperty({ required: false, nullable: true })
  destinationTaxId!: string | null;

  @ApiProperty({ required: false, nullable: true })
  transporter!: string | null;

  @ApiProperty({ required: false, nullable: true })
  transporterPlate!: string | null;

  @ApiProperty({ required: false, nullable: true })
  motive!: string | null;

  @ApiProperty({ type: [String], description: 'UUIDs de los animales movilizados' })
  animalIds!: string[];

  @ApiProperty()
  headCount!: number;

  @ApiProperty({ enum: MovementGuideStatus })
  status!: MovementGuideStatus;

  @ApiProperty({ required: false, nullable: true })
  notes!: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: Date;
}

/** Sobre paginado `{ data, meta }` del listado de guías de movilización (GSMI). */
export class PaginatedMovementGuideResponseDto {
  @ApiProperty({ type: () => MovementGuideResponseDto, isArray: true })
  data!: MovementGuideResponseDto[];

  @ApiProperty({ type: () => PageMetaDto })
  meta!: PageMetaDto;
}

// ─── Número de guía sugerido ──────────────────────────────────────────────────

export class NextGuideNumberResponseDto {
  @ApiProperty({ description: 'Número de guía sugerido (GSMI-YYYY-NNNNN)' })
  suggested!: string;
}

// ─── GSMI detalle con animales hidratados ────────────────────────────────────

export class GuideAnimalResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ required: false, nullable: true })
  officialTag!: string | null;

  @ApiProperty({ required: false, nullable: true })
  privateTag!: string | null;

  @ApiProperty({ required: false, nullable: true })
  name!: string | null;

  @ApiProperty({ required: false, nullable: true })
  breed!: string | null;

  @ApiProperty({ description: 'MALE | FEMALE' })
  sex!: string;

  @ApiProperty({ required: false, nullable: true, format: 'date-time' })
  birthDate!: Date | null;
}

export class MovementGuideDetailResponseDto extends MovementGuideResponseDto {
  @ApiProperty({ type: () => GuideAnimalResponseDto, isArray: true })
  animals!: GuideAnimalResponseDto[];
}
