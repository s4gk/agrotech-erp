import { ApiProperty } from '@nestjs/swagger';
import { FarmType } from '@prisma/client';

/**
 * DTOs de respuesta (contrato Swagger) del módulo Analytics. Modelan los objetos
 * computados que devuelven los endpoints de KPIs, tendencias, series reproductivas,
 * series productivas y comparativa entre fincas. NO alteran el runtime.
 */

// ─── Shared: KPIs por finca ───────────────────────────────────────────────────

export class FarmKpisResponseDto {
  @ApiProperty({ format: 'uuid' })
  farmId!: string;

  @ApiProperty()
  totalAnimals!: number;

  @ApiProperty()
  females!: number;

  @ApiProperty()
  males!: number;

  @ApiProperty()
  pregnant!: number;

  @ApiProperty()
  lactating!: number;

  @ApiProperty()
  calvesYtd!: number;

  @ApiProperty()
  birthsLast12m!: number;

  @ApiProperty({ required: false, nullable: true, type: Number })
  avgDailyGainKg!: number | null;

  @ApiProperty({ required: false, nullable: true, type: Number })
  totalWeightKg!: number | null;

  @ApiProperty({ required: false, nullable: true, type: Number })
  avgCalvingInterval!: number | null;

  @ApiProperty({ type: Number })
  incomeYtd!: number;

  @ApiProperty({ type: Number })
  expenseYtd!: number;

  @ApiProperty({ type: Number })
  netYtd!: number;

  @ApiProperty({ type: Number })
  milkSalesYtd!: number;
}

// ─── Dashboard ejecutivo ──────────────────────────────────────────────────────

export class DashboardTotalsResponseDto {
  @ApiProperty()
  totalAnimals!: number;

  @ApiProperty()
  females!: number;

  @ApiProperty()
  males!: number;

  @ApiProperty()
  pregnant!: number;

  @ApiProperty()
  lactating!: number;

  @ApiProperty()
  calvesYtd!: number;

  @ApiProperty()
  birthsLast12m!: number;

  @ApiProperty({ required: false, nullable: true, type: Number })
  avgDailyGainKg!: number | null;

  @ApiProperty({ required: false, nullable: true, type: Number })
  totalWeightKg!: number | null;

  @ApiProperty({ required: false, nullable: true, type: Number })
  avgCalvingInterval!: number | null;

  @ApiProperty({ type: Number })
  incomeYtd!: number;

  @ApiProperty({ type: Number })
  expenseYtd!: number;

  @ApiProperty({ type: Number })
  netYtd!: number;

  @ApiProperty({ type: Number })
  milkSalesYtd!: number;

  @ApiProperty({ type: Number, description: 'Tasa de preñez en %' })
  pregnancyRate!: number;
}

export class DashboardFarmItemResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ type: () => FarmKpisResponseDto })
  kpis!: FarmKpisResponseDto;
}

export class DashboardResponseDto {
  @ApiProperty({ type: () => DashboardTotalsResponseDto })
  totals!: DashboardTotalsResponseDto;

  @ApiProperty({ type: () => DashboardFarmItemResponseDto, isArray: true })
  farms!: DashboardFarmItemResponseDto[];
}

// ─── Tendencia histórica (snapshots diarios) ─────────────────────────────────

export class KpiTrendItemResponseDto {
  @ApiProperty({ description: 'Fecha del snapshot (YYYY-MM-DD)' })
  date!: string;

  @ApiProperty()
  totalAnimals!: number;

  @ApiProperty({ type: Number })
  netYtd!: number;

  @ApiProperty({ type: Number })
  milkSalesYtd!: number;

  @ApiProperty()
  calvesYtd!: number;
}

// ─── Series reproductivas ─────────────────────────────────────────────────────

export class CalvingIntervalItemResponseDto {
  @ApiProperty({ description: 'Mes (YYYY-MM)' })
  month!: string;

  @ApiProperty({ description: 'IEP promedio en días' })
  avgDays!: number;

  @ApiProperty()
  count!: number;
}

export class OpenDaysItemResponseDto {
  @ApiProperty({ description: 'Mes (YYYY-MM)' })
  month!: string;

  @ApiProperty({ description: 'Días abiertos promedio' })
  avgDays!: number;

  @ApiProperty()
  count!: number;
}

export class BirthsSeriesItemResponseDto {
  @ApiProperty({ description: 'Mes (YYYY-MM)' })
  month!: string;

  @ApiProperty()
  count!: number;
}

export class ReproductiveSeriesResponseDto {
  @ApiProperty({ type: () => CalvingIntervalItemResponseDto, isArray: true })
  calvingInterval!: CalvingIntervalItemResponseDto[];

  @ApiProperty({ type: () => OpenDaysItemResponseDto, isArray: true })
  openDays!: OpenDaysItemResponseDto[];

  @ApiProperty({ type: () => BirthsSeriesItemResponseDto, isArray: true })
  birthsSeries!: BirthsSeriesItemResponseDto[];
}

// ─── Series productivas ───────────────────────────────────────────────────────

export class GmdSeriesItemResponseDto {
  @ApiProperty({ description: 'Mes (YYYY-MM)' })
  month!: string;

  @ApiProperty({ type: Number, description: 'GMD promedio en kg' })
  avgGmd!: number;

  @ApiProperty()
  samples!: number;
}

export class GmdProjectionItemResponseDto {
  @ApiProperty()
  index!: number;

  @ApiProperty({ type: Number })
  value!: number;
}

export class MilkSeriesItemResponseDto {
  @ApiProperty({ description: 'Mes (YYYY-MM)' })
  month!: string;

  @ApiProperty({ type: Number })
  liters!: number;

  @ApiProperty({ type: Number })
  amount!: number;
}

export class LactationCurveItemResponseDto {
  @ApiProperty()
  day!: number;

  @ApiProperty({ type: Number })
  liters!: number;
}

export class LactationParamsResponseDto {
  @ApiProperty({ type: Number, description: 'Parámetro a (Wood)' })
  a!: number;

  @ApiProperty({ type: Number, description: 'Parámetro b (Wood)' })
  b!: number;

  @ApiProperty({ type: Number, description: 'Parámetro c (Wood)' })
  c!: number;

  @ApiProperty()
  peakDay!: number;

  @ApiProperty({ type: Number })
  peakLiters!: number;

  @ApiProperty()
  total305!: number;
}

export class ProductiveSeriesResponseDto {
  @ApiProperty({ type: () => GmdSeriesItemResponseDto, isArray: true })
  gmdSeries!: GmdSeriesItemResponseDto[];

  @ApiProperty({ type: () => GmdProjectionItemResponseDto, isArray: true })
  gmdProjection!: GmdProjectionItemResponseDto[];

  @ApiProperty({ type: () => MilkSeriesItemResponseDto, isArray: true })
  milkSeries!: MilkSeriesItemResponseDto[];

  @ApiProperty({ type: () => LactationCurveItemResponseDto, isArray: true })
  lactationCurve!: LactationCurveItemResponseDto[];

  @ApiProperty({ type: () => LactationParamsResponseDto })
  lactationParams!: LactationParamsResponseDto;
}

// ─── Comparativa entre fincas ─────────────────────────────────────────────────

export class FarmComparisonItemResponseDto {
  @ApiProperty({ format: 'uuid' })
  farmId!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ enum: FarmType })
  farmType!: FarmType;

  @ApiProperty({ required: false, nullable: true, type: Number, description: 'Hectáreas' })
  hectares!: number | null;

  @ApiProperty()
  totalAnimals!: number;

  @ApiProperty({ required: false, nullable: true, type: Number, description: 'Cabezas/ha' })
  stockingRate!: number | null;

  @ApiProperty({ type: Number, description: 'Tasa de preñez en %' })
  pregnancyRate!: number;

  @ApiProperty({ required: false, nullable: true, type: Number })
  avgDailyGainKg!: number | null;

  @ApiProperty({ required: false, nullable: true, type: Number })
  avgCalvingInterval!: number | null;

  @ApiProperty({ type: Number })
  netYtd!: number;

  @ApiProperty({ type: Number })
  milkSalesYtd!: number;
}

// ─── Recompute (job snapshot manual) ─────────────────────────────────────────

export class RecomputeResponseDto {
  @ApiProperty({ description: 'Número de fincas procesadas' })
  farms!: number;

  @ApiProperty({ description: 'Fecha del snapshot (YYYY-MM-DD)' })
  date!: string;
}
