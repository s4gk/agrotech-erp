import { Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiOkResponse,
  ApiCreatedResponse,
} from '@nestjs/swagger';
import { AnalyticsService } from './analytics.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtPayload } from '../auth/interfaces/jwt-payload.interface';
import {
  DashboardResponseDto,
  KpiTrendItemResponseDto,
  ReproductiveSeriesResponseDto,
  ProductiveSeriesResponseDto,
  FarmComparisonItemResponseDto,
  RecomputeResponseDto,
} from './dto/responses/analytics.response';

@ApiTags('Analytics')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller({ path: 'analytics', version: '1' })
export class AnalyticsController {
  constructor(private readonly service: AnalyticsService) {}

  @Get('dashboard')
  @ApiOperation({ summary: 'Dashboard ejecutivo: KPIs agregados en tiempo real' })
  @ApiOkResponse({ type: DashboardResponseDto })
  dashboard(@CurrentUser() user: JwtPayload, @Query('farmId') farmId?: string) {
    return this.service.executiveDashboard(user.organizationId, farmId);
  }

  @Get('trend')
  @ApiOperation({ summary: 'Tendencia histórica de KPIs (snapshots del job nocturno)' })
  @ApiOkResponse({ type: KpiTrendItemResponseDto, isArray: true })
  trend(
    @CurrentUser() user: JwtPayload,
    @Query('farmId') farmId?: string,
    @Query('days') days?: string,
  ) {
    return this.service.kpiTrend(user.organizationId, { farmId, days: days ? +days : undefined });
  }

  @Get('reproductive')
  @ApiOperation({ summary: 'Series reproductivas: IEP, días abiertos, nacimientos' })
  @ApiOkResponse({ type: ReproductiveSeriesResponseDto })
  reproductive(@CurrentUser() user: JwtPayload, @Query('farmId') farmId?: string) {
    return this.service.reproductiveSeries(user.organizationId, farmId);
  }

  @Get('productive')
  @ApiOperation({ summary: 'Series productivas: GMD, leche y curva de lactancia (Wood)' })
  @ApiOkResponse({ type: ProductiveSeriesResponseDto })
  productive(
    @CurrentUser() user: JwtPayload,
    @Query('farmId') farmId?: string,
    @Query('a') a?: string,
    @Query('b') b?: string,
    @Query('c') c?: string,
  ) {
    return this.service.productiveSeries(user.organizationId, {
      farmId,
      a: a ? +a : undefined,
      b: b ? +b : undefined,
      c: c ? +c : undefined,
    });
  }

  @Get('comparison')
  @ApiOperation({ summary: 'Comparativa de KPIs entre fincas (grupos empresariales)' })
  @ApiOkResponse({ type: FarmComparisonItemResponseDto, isArray: true })
  comparison(@CurrentUser() user: JwtPayload) {
    return this.service.farmComparison(user.organizationId);
  }

  @Post('recompute')
  @ApiOperation({ summary: 'Forzar recálculo de snapshots de KPIs (manual)' })
  @ApiCreatedResponse({ type: RecomputeResponseDto })
  recompute() {
    return this.service.snapshotAllFarms();
  }
}
