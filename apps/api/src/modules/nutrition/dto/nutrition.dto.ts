import {
  IsString,
  IsOptional,
  IsNumber,
  Min,
  Max,
  IsUUID,
  IsArray,
} from 'class-validator';

export class CreateFeedIngredientDto {
  @IsString() name!: string;
  @IsOptional() @IsUUID() farmId?: string;
  @IsNumber() @Min(1) @Max(100) dryMatterPct!: number;
  @IsNumber() @Min(0) @Max(100) tdnPct!: number;
  @IsNumber() @Min(0) @Max(100) crudeProteinPct!: number;
  @IsOptional() @IsNumber() @Min(0) @Max(100) calciumPct?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(100) phosphorusPct?: number;
  @IsNumber() @Min(0) costPerKg!: number;
  @IsOptional() @IsNumber() @Min(0) @Max(100) maxInclusionPct?: number;
  @IsOptional() @IsString() notes?: string;
}

export class UpdateFeedIngredientDto {
  @IsOptional() @IsString() name?: string;
  @IsOptional() @IsNumber() @Min(1) @Max(100) dryMatterPct?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(100) tdnPct?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(100) crudeProteinPct?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(100) calciumPct?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(100) phosphorusPct?: number;
  @IsOptional() @IsNumber() @Min(0) costPerKg?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(100) maxInclusionPct?: number;
  @IsOptional() @IsString() notes?: string;
}

export class BalanceRationDto {
  // Opción A: categoría con preset (con overrides opcionales)
  @IsOptional() @IsString() category?: string;
  // Opción B / overrides: requerimientos explícitos
  @IsOptional() @IsNumber() @Min(0.1) dmiKg?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(100) minTdnPct?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(100) minCpPct?: number;
  // Ingredientes a considerar (por defecto: todos los activos de la org/finca)
  @IsOptional() @IsArray() @IsUUID('all', { each: true }) ingredientIds?: string[];
  @IsOptional() @IsUUID() farmId?: string;
}
