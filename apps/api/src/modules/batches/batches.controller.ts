import { Controller, Post, Get, Patch, Body, Param, Query, UseGuards } from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
} from '@nestjs/swagger';
import { BatchesService } from './batches.service';
import { BatchOperationsService } from './batch-operations.service';
import { BatchMetricsService } from './batch-metrics.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtPayload } from '../auth/interfaces/jwt-payload.interface';
import {
  CreateBatchDto,
  UpdateBatchDto,
  IntakeDto,
  TransferDto,
  RemoveDto,
  GroupWeighingDto,
  BatchVaccinationDto,
  StatusChangeDto,
  MovePaddockDto,
  SplitDto,
  MergeDto,
} from './dto/batch.dto';
import { AnimalBatchResponseDto, PaginatedAnimalBatchResponseDto } from './dto/responses/animal-batch.response';
import { BatchEventResponseDto, PaginatedBatchEventResponseDto } from './dto/responses/batch-event.response';
import { BatchMetricsResponseDto } from './dto/responses/batch-metrics.response';
import {
  BatchDashboardItemDto,
  TransferResultDto,
  RemoveResultDto,
  SplitResultDto,
  MergeResultDto,
  WeighingResultDto,
  VaccinationResultDto,
  StatusChangeResultDto,
  MovePaddockResultDto,
} from './dto/responses/batch-operation.response';

@ApiTags('Batches')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller({ path: 'batches', version: '1' })
export class BatchesController {
  constructor(
    private readonly batches: BatchesService,
    private readonly ops: BatchOperationsService,
    private readonly metrics: BatchMetricsService,
  ) {}

  // ─── CRUD ───
  @Post()
  @ApiOperation({ summary: 'Crear lote (engorde, reproductivo, ordeño, sanitario, cuarentena)' })
  @ApiCreatedResponse({ type: AnimalBatchResponseDto })
  create(@CurrentUser() user: JwtPayload, @Body() dto: CreateBatchDto) {
    return this.batches.create(user.organizationId, dto, user.sub);
  }

  @Get()
  @ApiOperation({ summary: 'Listar lotes' })
  @ApiOkResponse({ type: PaginatedAnimalBatchResponseDto })
  list(
    @CurrentUser() user: JwtPayload,
    @Query('farmId') farmId?: string,
    @Query('type') type?: string,
    @Query('status') status?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.batches.list(
      user.organizationId,
      farmId,
      type,
      status,
      page ? +page : undefined,
      limit ? +limit : undefined,
    );
  }

  @Get('farms/:farmId/dashboard')
  @ApiOperation({ summary: 'Comparativa de lotes de una finca' })
  @ApiOkResponse({ type: BatchDashboardItemDto, isArray: true })
  dashboard(@Param('farmId') farmId: string, @CurrentUser() user: JwtPayload) {
    return this.metrics.dashboard(user.organizationId, farmId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Detalle del lote con miembros activos' })
  @ApiOkResponse({ type: AnimalBatchResponseDto })
  findOne(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.batches.findOne(user.organizationId, id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Editar parámetros del lote' })
  @ApiOkResponse({ type: AnimalBatchResponseDto })
  update(@Param('id') id: string, @CurrentUser() user: JwtPayload, @Body() dto: UpdateBatchDto) {
    return this.batches.update(user.organizationId, id, dto);
  }

  @Post(':id/close')
  @ApiOperation({ summary: 'Cerrar lote' })
  @ApiOkResponse({ type: AnimalBatchResponseDto })
  close(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.batches.close(user.organizationId, id, user.sub);
  }

  @Get(':id/history')
  @ApiOperation({ summary: 'Bitácora de eventos del lote' })
  @ApiOkResponse({ type: PaginatedBatchEventResponseDto })
  history(
    @Param('id') id: string,
    @CurrentUser() user: JwtPayload,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.batches.history(
      user.organizationId,
      id,
      page ? +page : undefined,
      limit ? +limit : undefined,
    );
  }

  @Get(':id/metrics')
  @ApiOperation({ summary: 'Indicadores grupales del lote (según tipo)' })
  @ApiOkResponse({ type: BatchMetricsResponseDto })
  metricsOf(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.metrics.metrics(user.organizationId, id);
  }

  // ─── Movimientos ───
  @Post(':id/intake')
  @ApiOperation({ summary: 'Ingresar animales al lote' })
  @ApiOkResponse({ type: AnimalBatchResponseDto })
  intake(@Param('id') id: string, @CurrentUser() user: JwtPayload, @Body() dto: IntakeDto) {
    return this.batches.intake(user.organizationId, id, dto.animalIds, dto.date, user.sub);
  }

  @Post(':id/transfer')
  @ApiOperation({ summary: 'Transferir animales a otro lote' })
  @ApiOkResponse({ type: TransferResultDto })
  transfer(@Param('id') id: string, @CurrentUser() user: JwtPayload, @Body() dto: TransferDto) {
    return this.ops.transfer(user.organizationId, id, dto, user.sub);
  }

  @Post(':id/remove')
  @ApiOperation({ summary: 'Sacar animales (venta/muerte/liberación con retorno)' })
  @ApiOkResponse({ type: RemoveResultDto })
  remove(@Param('id') id: string, @CurrentUser() user: JwtPayload, @Body() dto: RemoveDto) {
    return this.ops.remove(user.organizationId, id, dto, user.sub);
  }

  @Post(':id/split')
  @ApiOperation({ summary: 'Dividir lote por criterio (peso/sexo/manual)' })
  @ApiOkResponse({ type: SplitResultDto })
  split(@Param('id') id: string, @CurrentUser() user: JwtPayload, @Body() dto: SplitDto) {
    return this.ops.split(user.organizationId, id, dto, user.sub);
  }

  @Post('merge')
  @ApiOperation({ summary: 'Fusionar lotes en uno destino' })
  @ApiOkResponse({ type: MergeResultDto })
  merge(@CurrentUser() user: JwtPayload, @Body() dto: MergeDto) {
    return this.ops.merge(user.organizationId, dto, user.sub);
  }

  // ─── Faenas masivas ───
  @Post(':id/weighing')
  @ApiOperation({ summary: 'Pesaje grupal (báscula total o lista individual)' })
  @ApiOkResponse({ type: WeighingResultDto })
  weighing(@Param('id') id: string, @CurrentUser() user: JwtPayload, @Body() dto: GroupWeighingDto) {
    return this.ops.weighing(user.organizationId, id, dto, user.sub);
  }

  @Post(':id/vaccination')
  @ApiOperation({ summary: 'Vacunación masiva del lote' })
  @ApiOkResponse({ type: VaccinationResultDto })
  vaccination(@Param('id') id: string, @CurrentUser() user: JwtPayload, @Body() dto: BatchVaccinationDto) {
    return this.ops.vaccinate(user.organizationId, id, dto, user.sub);
  }

  @Post(':id/status-change')
  @ApiOperation({ summary: 'Cambio masivo de estado de los animales del lote' })
  @ApiOkResponse({ type: StatusChangeResultDto })
  statusChange(@Param('id') id: string, @CurrentUser() user: JwtPayload, @Body() dto: StatusChangeDto) {
    return this.ops.statusChange(user.organizationId, id, dto, user.sub);
  }

  @Post(':id/move-paddock')
  @ApiOperation({ summary: 'Cambio de potrero del lote' })
  @ApiOkResponse({ type: MovePaddockResultDto })
  movePaddock(@Param('id') id: string, @CurrentUser() user: JwtPayload, @Body() dto: MovePaddockDto) {
    return this.ops.movePaddock(user.organizationId, id, dto, user.sub);
  }
}
