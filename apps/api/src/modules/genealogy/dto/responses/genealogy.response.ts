import { ApiProperty } from '@nestjs/swagger';

/**
 * DTOs de respuesta (contrato Swagger) del módulo Genealogy. Modelan el árbol
 * genealógico recursivo (PedigreeNode) y el coeficiente de consanguinidad de
 * Wright calculados por el servicio. NO alteran el runtime.
 */

// ─── Nodo del árbol de pedigree (recursivo) ───────────────────────────────────

export class PedigreeNodeResponseDto {
  @ApiProperty({ required: false, nullable: true, format: 'uuid' })
  id!: string | null;

  @ApiProperty({ required: false, nullable: true })
  name!: string | null;

  @ApiProperty({ required: false, nullable: true })
  officialTag!: string | null;

  @ApiProperty({ required: false, nullable: true })
  privateTag!: string | null;

  @ApiProperty({ required: false, nullable: true, description: 'MALE | FEMALE' })
  sex!: string | null;

  @ApiProperty({ required: false, nullable: true })
  breed!: string | null;

  @ApiProperty({ required: false, nullable: true, description: 'Fecha de nacimiento (YYYY-MM-DD)' })
  birthDate!: string | null;

  @ApiProperty({ required: false, nullable: true, type: () => PedigreeNodeResponseDto })
  sire!: PedigreeNodeResponseDto | null;

  @ApiProperty({ required: false, nullable: true, type: () => PedigreeNodeResponseDto })
  dam!: PedigreeNodeResponseDto | null;
}

// ─── Coeficiente de consanguinidad ────────────────────────────────────────────

export class InbreedingCoefficientResponseDto {
  @ApiProperty({ type: Number, description: 'Coeficiente F de Wright (0–0.5)' })
  coefficient!: number;

  @ApiProperty({ type: Number, description: 'Coeficiente en porcentaje (0–50)' })
  percent!: number;

  @ApiProperty({ description: 'Número de ancestros cargados para el cálculo' })
  ancestorsLoaded!: number;

  @ApiProperty({ description: 'Indica si se dispone de ambos progenitores (cálculo completo)' })
  complete!: boolean;
}

// ─── Pedigree completo (árbol + consanguinidad) ───────────────────────────────

export class PedigreeResponseDto {
  @ApiProperty({ type: () => PedigreeNodeResponseDto, nullable: true })
  tree!: PedigreeNodeResponseDto | null;

  @ApiProperty({ type: () => InbreedingCoefficientResponseDto })
  inbreeding!: InbreedingCoefficientResponseDto;
}
