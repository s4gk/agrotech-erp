import { ApiProperty } from '@nestjs/swagger';
import { PageMetaDto } from '../../../../common/pagination/page-meta.dto';

/**
 * Forma de respuesta (contrato Swagger) de un ingrediente/alimento. Espeja
 * los campos escalares del modelo Prisma `FeedIngredient`. Documenta /api/docs;
 * NO altera el runtime (los endpoints devuelven la entidad Prisma).
 */
export class FeedIngredientResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  organizationId!: string;

  @ApiProperty({ format: 'uuid', required: false, nullable: true })
  farmId?: string | null;

  @ApiProperty()
  name!: string;

  @ApiProperty({ type: Number, description: 'Materia seca (%) — decimal' })
  dryMatterPct!: number;

  @ApiProperty({ type: Number, description: 'NDT/TDN (%) base MS — decimal' })
  tdnPct!: number;

  @ApiProperty({ type: Number, description: 'Proteína cruda (%) base MS — decimal' })
  crudeProteinPct!: number;

  @ApiProperty({ type: Number, required: false, nullable: true, description: 'Calcio (%) base MS — decimal' })
  calciumPct?: number | null;

  @ApiProperty({ type: Number, required: false, nullable: true, description: 'Fósforo (%) base MS — decimal' })
  phosphorusPct?: number | null;

  @ApiProperty({ type: Number, description: 'Costo por kg (tal cual) — decimal' })
  costPerKg!: number;

  @ApiProperty({ type: Number, required: false, nullable: true, description: 'Tope máximo de inclusión (%) — decimal' })
  maxInclusionPct?: number | null;

  @ApiProperty({ required: false, nullable: true })
  notes?: string | null;

  @ApiProperty()
  isActive!: boolean;

  @ApiProperty({ format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: Date;
}

/** Sobre paginado `{ data, meta }` del listado de ingredientes/alimentos. */
export class PaginatedFeedIngredientResponseDto {
  @ApiProperty({ type: () => FeedIngredientResponseDto, isArray: true })
  data!: FeedIngredientResponseDto[];

  @ApiProperty({ type: () => PageMetaDto })
  meta!: PageMetaDto;
}

/**
 * Preset de requerimientos nutricionales para una categoría animal.
 */
export class RequirementPresetDto {
  @ApiProperty({ description: 'Clave de la categoría (ej. VACA_LACTANCIA)' })
  key!: string;

  @ApiProperty({ description: 'Descripción legible de la categoría' })
  label!: string;

  @ApiProperty({ type: Number, description: 'Consumo de materia seca objetivo (kg MS/día)' })
  dmiKg!: number;

  @ApiProperty({ type: Number, description: '% NDT mínimo (base materia seca)' })
  minTdnPct!: number;

  @ApiProperty({ type: Number, description: '% PC mínimo (base materia seca)' })
  minCpPct!: number;
}

/**
 * Requerimiento nutricional de referencia incluido en el análisis de ración.
 */
export class NutrientRequirementDto {
  @ApiProperty({ type: Number })
  dmiKg!: number;

  @ApiProperty({ type: Number })
  minTdnPct!: number;

  @ApiProperty({ type: Number })
  minCpPct!: number;
}

/**
 * Ítem individual de la mezcla formulada (ración de mínimo costo).
 */
export class RationItemDto {
  @ApiProperty({ format: 'uuid' })
  ingredientId!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ type: Number, description: 'Kg tal cual (as-fed)' })
  kgAsFed!: number;

  @ApiProperty({ type: Number, description: 'Kg en materia seca' })
  kgDryMatter!: number;

  @ApiProperty({ type: Number, description: '% de la MS total de la ración' })
  pctOfDm!: number;

  @ApiProperty({ type: Number, description: 'Costo diario (moneda local)' })
  costPerDay!: number;
}

/**
 * Análisis nutricional de la ración resultante.
 */
export class RationAnalysisDto {
  @ApiProperty({ type: Number, description: 'Materia seca total (kg)' })
  dmKg!: number;

  @ApiProperty({ type: Number, description: '% NDT base MS de la mezcla' })
  tdnPct!: number;

  @ApiProperty({ type: Number, description: '% PC base MS de la mezcla' })
  cpPct!: number;

  @ApiProperty({ type: Number, required: false, nullable: true, description: '% Calcio base MS (null si no informado)' })
  caPct?: number | null;

  @ApiProperty({ type: Number, required: false, nullable: true, description: '% Fósforo base MS (null si no informado)' })
  pPct?: number | null;

  @ApiProperty({ type: () => NutrientRequirementDto, description: 'Requerimientos usados para formular' })
  required!: NutrientRequirementDto;

  @ApiProperty({ description: '¿La mezcla cumple el mínimo de NDT?' })
  meetsTdn!: boolean;

  @ApiProperty({ description: '¿La mezcla cumple el mínimo de PC?' })
  meetsCp!: boolean;
}

/**
 * Respuesta del endpoint de formulación de ración de mínimo costo (balance).
 */
export class BalanceResultDto {
  @ApiProperty({ description: '¿Se encontró una mezcla factible?' })
  feasible!: boolean;

  @ApiProperty({ required: false, nullable: true, description: 'Mensaje explicativo cuando no es factible' })
  message?: string | null;

  @ApiProperty({ type: () => RationItemDto, isArray: true })
  items!: RationItemDto[];

  @ApiProperty({ type: Number, description: 'Costo total diario de la ración' })
  totalCostPerDay!: number;

  @ApiProperty({ type: () => RationAnalysisDto })
  analysis!: RationAnalysisDto;
}
