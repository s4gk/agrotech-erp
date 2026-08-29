import { Controller, Post, Get, Put, Patch, Body, Param, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiOkResponse, ApiCreatedResponse } from '@nestjs/swagger';
import { MilkService } from './milk.service';
import { LactationService } from './lactation.service';
import { QualityService } from './quality.service';
import { PricingService } from './pricing.service';
import { MilkSnapshotService } from './milk-snapshot.service';
import { QualityRuleSet } from './lib/quality-pricing';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtPayload } from '../auth/interfaces/jwt-payload.interface';
import {
  OpenSessionDto,
  AddRecordsDto,
  TankReadingDto,
  QualityTestDto,
  OpenLactationDto,
  SettleQualityDto,
} from './dto/milk.dto';
import { MilkingSessionResponseDto } from './dto/responses/milking-session.response';
import { MilkingSessionDetailResponseDto } from './dto/responses/milking-session-detail.response';
import { MilkingSessionListItemDto, PaginatedMilkingSessionResponseDto } from './dto/responses/milking-session-list.response';
import { AddRecordsResponseDto } from './dto/responses/add-records.response';
import { CloseSessionResponseDto } from './dto/responses/close-session.response';
import { LactationResponseDto, PaginatedLactationResponseDto } from './dto/responses/lactation.response';
import { LactationCurveResponseDto } from './dto/responses/lactation-curve.response';
import { LactationForecastResponseDto } from './dto/responses/lactation-forecast.response';
import { AnimalHistoryResponseDto } from './dto/responses/animal-history.response';
import { FarmProductionDailyDto } from './dto/responses/farm-production.response';
import { ByMilkerResponseDto } from './dto/responses/by-milker.response';
import { ByBatchResponseDto } from './dto/responses/by-batch.response';
import { ByTankResponseDto } from './dto/responses/by-tank.response';
import { LactationStatusResponseDto } from './dto/responses/lactation-status.response';
import { MilkQualityTestResponseDto } from './dto/responses/milk-quality-test.response';
import { TankReadingResponseDto } from './dto/responses/tank-reading-settlement.response';
import { QualityPreviewResponseDto, QualityRuleSetDto } from './dto/responses/quality-preview.response';
import { PricingRulesInfoResponseDto } from './dto/responses/pricing-rules-info.response';
import { MilkKpisResponseDto } from './dto/responses/milk-kpis.response';
import { SnapshotRunResponseDto } from './dto/responses/snapshot-run.response';
import { QualityTrendPointDto } from './dto/responses/quality-trend.response';

@ApiTags('Milk')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller({ path: 'milk', version: '1' })
export class MilkController {
  constructor(
    private readonly milk: MilkService,
    private readonly lactations: LactationService,
    private readonly quality: QualityService,
    private readonly pricing: PricingService,
    private readonly snapshot: MilkSnapshotService,
  ) {}

  // ─── Sesiones de ordeño ───
  @Post('sessions')
  @ApiOperation({ summary: 'Abrir sesión de ordeño (finca, fecha, turno)' })
  @ApiCreatedResponse({ type: MilkingSessionResponseDto })
  openSession(@CurrentUser() user: JwtPayload, @Body() dto: OpenSessionDto) {
    return this.milk.openSession(user.organizationId, dto, user.sub);
  }

  @Post('sessions/:id/records')
  @ApiOperation({ summary: 'Registrar producción de vacas en la sesión (lote o individual)' })
  @ApiCreatedResponse({ type: AddRecordsResponseDto })
  addRecords(@Param('id') id: string, @CurrentUser() user: JwtPayload, @Body() dto: AddRecordsDto) {
    return this.milk.addRecords(user.organizationId, id, dto);
  }

  @Patch('sessions/:id/records')
  @ApiOperation({
    summary: 'Guardado incremental: crea o corrige el renglón de cada vaca sin duplicar',
  })
  @ApiOkResponse({ description: 'Cuántos renglones se crearon, se corrigieron y cuántos ya estaban' })
  patchRecords(@Param('id') id: string, @CurrentUser() user: JwtPayload, @Body() dto: AddRecordsDto) {
    return this.milk.patchRecords(user.organizationId, id, dto);
  }

  @Post('sessions/:id/close')
  @ApiOperation({ summary: 'Cerrar sesión → rollups + recálculo de lactancias' })
  @ApiOkResponse({ type: CloseSessionResponseDto })
  closeSession(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.milk.closeSession(user.organizationId, id);
  }

  @Get('sessions/:id')
  @ApiOperation({ summary: 'Detalle de la sesión con sus registros' })
  @ApiOkResponse({ type: MilkingSessionDetailResponseDto })
  getSession(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.milk.getSession(user.organizationId, id);
  }

  @Get('farms/:farmId/sessions')
  @ApiOperation({ summary: 'Listar sesiones de ordeño de una finca' })
  @ApiOkResponse({ type: PaginatedMilkingSessionResponseDto })
  listSessions(
    @Param('farmId') farmId: string,
    @CurrentUser() user: JwtPayload,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.milk.listSessions(
      user.organizationId,
      farmId,
      from,
      to,
      page ? +page : undefined,
      limit ? +limit : undefined,
    );
  }

  // ─── Producción por dimensión ───
  @Get('animals/:animalId/history')
  @ApiOperation({ summary: 'Producción histórica de una vaca + lactancias' })
  @ApiOkResponse({ type: AnimalHistoryResponseDto })
  animalHistory(@Param('animalId') animalId: string, @CurrentUser() user: JwtPayload) {
    return this.milk.getAnimalHistory(user.organizationId, animalId);
  }

  @Get('animals/:animalId/lactations')
  @ApiOperation({ summary: 'Lactancias (múltiples) de una vaca' })
  @ApiOkResponse({ type: PaginatedLactationResponseDto })
  animalLactations(
    @Param('animalId') animalId: string,
    @CurrentUser() user: JwtPayload,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.lactations.listByAnimal(
      user.organizationId,
      animalId,
      page ? +page : undefined,
      limit ? +limit : undefined,
    );
  }

  @Get('farms/:farmId/production')
  @ApiOperation({ summary: 'Producción por finca (period=daily|monthly|annual)' })
  @ApiOkResponse({ type: FarmProductionDailyDto, isArray: true })
  farmProduction(
    @Param('farmId') farmId: string,
    @CurrentUser() user: JwtPayload,
    @Query('period') period?: 'daily' | 'monthly' | 'annual',
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.milk.getFarmProduction(user.organizationId, farmId, period ?? 'daily', from, to);
  }

  @Get('farms/:farmId/by-milker')
  @ApiOperation({ summary: 'Ranking de producción por ordeñador' })
  @ApiOkResponse({ type: ByMilkerResponseDto, isArray: true })
  byMilker(
    @Param('farmId') farmId: string,
    @CurrentUser() user: JwtPayload,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.milk.getByMilker(user.organizationId, farmId, from, to);
  }

  @Get('farms/:farmId/by-batch')
  @ApiOperation({ summary: 'Producción por lote de ordeño' })
  @ApiOkResponse({ type: ByBatchResponseDto, isArray: true })
  byBatch(
    @Param('farmId') farmId: string,
    @CurrentUser() user: JwtPayload,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.milk.getByBatch(user.organizationId, farmId, from, to);
  }

  @Get('farms/:farmId/tank')
  @ApiOperation({ summary: 'Producción y calidad por tanque' })
  @ApiOkResponse({ type: ByTankResponseDto })
  byTank(
    @Param('farmId') farmId: string,
    @CurrentUser() user: JwtPayload,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.milk.getByTank(user.organizationId, farmId, from, to);
  }

  @Get('farms/:farmId/lactation-status')
  @ApiOperation({ summary: 'Conteo de vacas en lactancia vs secas y DIM promedio' })
  @ApiOkResponse({ type: LactationStatusResponseDto })
  lactationStatus(@Param('farmId') farmId: string, @CurrentUser() user: JwtPayload) {
    return this.milk.getLactationStatus(user.organizationId, farmId);
  }

  // ─── Lactancia ───
  @Post('lactations')
  @ApiOperation({ summary: 'Abrir lactancia (parto)' })
  @ApiCreatedResponse({ type: LactationResponseDto })
  openLactation(@CurrentUser() user: JwtPayload, @Body() dto: OpenLactationDto) {
    return this.lactations.open(user.organizationId, dto, user.sub);
  }

  @Post('animals/:animalId/dry-off')
  @ApiOperation({ summary: 'Secar vaca (cerrar lactancia activa)' })
  @ApiOkResponse({ type: LactationResponseDto })
  dryOff(
    @Param('animalId') animalId: string,
    @CurrentUser() user: JwtPayload,
    @Body('dryOffDate') dryOffDate: string,
  ) {
    return this.lactations.dryOff(user.organizationId, animalId, dryOffDate, user.sub);
  }

  @Get('lactations/:id/curve')
  @ApiOperation({ summary: 'Curva de lactancia: puntos reales + Wood + pico + proyección 305d' })
  @ApiOkResponse({ type: LactationCurveResponseDto })
  curve(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.lactations.getCurve(user.organizationId, id);
  }

  @Get('lactations/:id/forecast')
  @ApiOperation({ summary: 'Predicción de producción futura' })
  @ApiOkResponse({ type: LactationForecastResponseDto })
  forecast(
    @Param('id') id: string,
    @CurrentUser() user: JwtPayload,
    @Query('days') days?: string,
  ) {
    return this.lactations.forecast(user.organizationId, id, days ? +days : 30);
  }

  @Post('lactations/:id/recompute')
  @ApiOperation({ summary: 'Recalcular métricas de la lactancia (idempotente)' })
  @ApiOkResponse({ type: LactationResponseDto })
  recompute(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.lactations.recomputeMetrics(id, user.organizationId);
  }

  // ─── Calidad ───
  @Post('quality/tank')
  @ApiOperation({ summary: 'Registrar lectura de tanque + liquidación de calidad' })
  @ApiCreatedResponse({ type: TankReadingResponseDto })
  tankReading(@CurrentUser() user: JwtPayload, @Body() dto: TankReadingDto) {
    return this.quality.registerTankReading(user.organizationId, dto, user.sub);
  }

  @Post('quality/tests')
  @ApiOperation({ summary: 'Registrar prueba de calidad individual (control lechero)' })
  @ApiCreatedResponse({ type: MilkQualityTestResponseDto })
  qualityTest(@CurrentUser() user: JwtPayload, @Body() dto: QualityTestDto) {
    return this.quality.registerTest(user.organizationId, dto);
  }

  @Post('quality/settle')
  @ApiOperation({ summary: 'Simular liquidación de calidad (sin persistir)' })
  @ApiOkResponse({ type: QualityPreviewResponseDto })
  settle(@CurrentUser() user: JwtPayload, @Body() dto: SettleQualityDto) {
    return this.quality.preview(user.organizationId, dto);
  }

  @Get('pricing-rules')
  @ApiOperation({ summary: 'Reglas de liquidación de calidad de la organización' })
  @ApiOkResponse({ type: PricingRulesInfoResponseDto })
  getPricingRules(@CurrentUser() user: JwtPayload) {
    return this.pricing.getRulesInfo(user.organizationId);
  }

  @Put('pricing-rules')
  @ApiOperation({ summary: 'Configurar reglas de liquidación (esquema del comprador)' })
  @ApiOkResponse({ type: QualityRuleSetDto })
  setPricingRules(@CurrentUser() user: JwtPayload, @Body() rules: QualityRuleSet) {
    return this.pricing.setRules(user.organizationId, rules);
  }

  @Get('farms/:farmId/kpis')
  @ApiOperation({ summary: 'KPIs lecheros de la finca (ventana 30d) para BI' })
  @ApiOkResponse({ type: MilkKpisResponseDto })
  milkKpis(@Param('farmId') farmId: string, @CurrentUser() user: JwtPayload) {
    return this.snapshot.computeMilkKpis(user.organizationId, farmId);
  }

  @Post('snapshot/run')
  @ApiOperation({ summary: 'Ejecutar snapshot de KPIs lecheros (manual/ops)' })
  @ApiOkResponse({ type: SnapshotRunResponseDto })
  runSnapshot() {
    return this.snapshot.snapshotAll();
  }

  @Get('farms/:farmId/quality/trend')
  @ApiOperation({ summary: 'Tendencia de calidad del tanque' })
  @ApiOkResponse({ type: QualityTrendPointDto, isArray: true })
  qualityTrend(
    @Param('farmId') farmId: string,
    @CurrentUser() user: JwtPayload,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.quality.getTrend(user.organizationId, farmId, from, to);
  }
}
