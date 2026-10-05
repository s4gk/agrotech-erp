import {
  Controller, Post, Get, Patch, Body, Param, Query, UseGuards, Req, Headers,
  BadRequestException,
} from '@nestjs/common';
import {
  ApiTags, ApiOperation, ApiBearerAuth,
  ApiOkResponse, ApiCreatedResponse,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtPayload } from '../auth/interfaces/jwt-payload.interface';
import { RfidCaptureMethod, RfidOperation } from '@agrotech/shared';
import { RfidResolverService } from './services/rfid-resolver.service';
import { RfidAssignmentService } from './services/rfid-assignment.service';
import { RfidIngestService } from './services/rfid-ingest.service';
import { RfidReaderService } from './services/rfid-reader.service';
import { RfidAlertService } from './services/rfid-alert.service';
import { RfidAnalyticsService } from './services/rfid-analytics.service';
import { RfidInventoryService } from './services/rfid-inventory.service';
import { CreateInventoryCountDto } from './dto/inventory-count.dto';
import {
  ResolveDto, AssignTagDto, RemoveTagDto, ReplaceTagDto, IngestReadDto, BatchReadsDto,
  CreateReaderDto, CreateLocationDto, HeartbeatDto, WebhookParamsDto,
} from './dto/rfid.dto';
import { RfidIngestResponseDto, RfidBatchIngestResponseDto } from './dto/responses/rfid-ingest.response';
import { RfidAssignResultDto, RfidRemoveResultDto, RfidReplaceResultDto } from './dto/responses/rfid-assign.response';
import { RfidAssignmentResponseDto } from './dto/responses/rfid-assignment.response';
import { RfidReaderResponseDto, PaginatedRfidReaderResponseDto } from './dto/responses/rfid-reader.response';
import { RfidReaderLocationResponseDto } from './dto/responses/rfid-reader-location.response';
import { RfidHeartbeatResponseDto } from './dto/responses/rfid-heartbeat.response';
import { RfidAlertResponseDto, PaginatedRfidAlertResponseDto } from './dto/responses/rfid-alert.response';
import {
  RfidSummaryResponseDto,
  RfidReadsPerDayItemDto,
  RfidReadsPerReaderItemDto,
  RfidMostDetectedItemDto,
  RfidMissingAnimalItemDto,
} from './dto/responses/rfid-analytics.response';

@ApiTags('RFID')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller({ path: 'rfid', version: '1' })
export class RfidController {
  constructor(
    private readonly resolver: RfidResolverService,
    private readonly assignments: RfidAssignmentService,
    private readonly ingest: RfidIngestService,
    private readonly readers: RfidReaderService,
    private readonly alerts: RfidAlertService,
    private readonly analytics: RfidAnalyticsService,
    private readonly inventory: RfidInventoryService,
  ) {}

  // ── Resolución (camino caliente del escáner USB-HID) ──
  @Post('resolve')
  @ApiOperation({ summary: 'Resolver EPC → animal (escáner USB-HID / lookup) + auditar lectura' })
  @ApiCreatedResponse({ type: RfidIngestResponseDto })
  async resolve(@CurrentUser() user: JwtPayload, @Body() dto: ResolveDto, @Req() req: any) {
    const result = await this.ingest.ingest(
      user.organizationId,
      { epc: dto.epc, source: RfidCaptureMethod.USB_HID, operation: RfidOperation.LOOKUP },
      user.sub,
      req.ip,
    );
    return result;
  }

  // ── Ingesta de lecturas ──
  @Post('reads')
  @ApiOperation({ summary: 'Registrar una lectura (BLE/fijo/manual)' })
  @ApiCreatedResponse({ type: RfidIngestResponseDto })
  read(@CurrentUser() user: JwtPayload, @Body() dto: IngestReadDto, @Req() req: any) {
    return this.ingest.ingest(user.organizationId, dto, user.sub, req.ip);
  }

  @Post('reads/batch')
  @ApiOperation({ summary: 'Ingesta por lotes (sync offline / lectores fijos)' })
  @ApiCreatedResponse({ type: RfidBatchIngestResponseDto })
  batch(@CurrentUser() user: JwtPayload, @Body() dto: BatchReadsDto, @Req() req: any) {
    return this.ingest.ingestBatch(user.organizationId, dto.reads, user.sub, req.ip);
  }

  // ── Tags / asignación ──
  @Post('tags/assign')
  @ApiOperation({ summary: 'Asignar tag a un animal' })
  @ApiCreatedResponse({ type: RfidAssignResultDto })
  assign(@CurrentUser() user: JwtPayload, @Body() dto: AssignTagDto) {
    return this.assignments.assign(user.organizationId, dto, user.sub);
  }

  @Post('tags/:tagId/remove')
  @ApiOperation({ summary: 'Remover asignación del tag' })
  @ApiCreatedResponse({ type: RfidRemoveResultDto })
  remove(@Param('tagId') tagId: string, @CurrentUser() user: JwtPayload, @Body() dto: RemoveTagDto) {
    return this.assignments.remove(user.organizationId, tagId, dto.reason, user.sub);
  }

  @Post('tags/:tagId/replace')
  @ApiOperation({ summary: 'Reemplazar tag de un animal por uno nuevo' })
  @ApiCreatedResponse({ type: RfidReplaceResultDto })
  replace(@Param('tagId') tagId: string, @CurrentUser() user: JwtPayload, @Body() dto: ReplaceTagDto) {
    return this.assignments.replace(user.organizationId, tagId, dto, user.sub);
  }

  // ── Inventario (conteo de potrero o lote con el lector) ──
  @Post('inventory-counts')
  @ApiOperation({
    summary: 'Guardar un conteo de potrero o lote hecho con el lector (idempotente por id del cliente)',
  })
  createInventoryCount(@CurrentUser() user: JwtPayload, @Body() dto: CreateInventoryCountDto) {
    return this.inventory.create(user.organizationId, dto, user.sub);
  }

  @Get('inventory-counts')
  @ApiOperation({ summary: 'Últimos conteos de inventario de una finca' })
  listInventoryCounts(@CurrentUser() user: JwtPayload, @Query('farmId') farmId?: string) {
    if (!farmId || !/^[0-9a-f-]{36}$/i.test(farmId)) throw new BadRequestException('farmId inválido');
    return this.inventory.list(user.organizationId, farmId);
  }

  @Get('tags/index')
  @ApiOperation({ summary: 'Índice EPC → animal de las chapetas activas (resolución en el teléfono, sin señal)' })
  tagIndex(@CurrentUser() user: JwtPayload, @Query('farmId') farmId?: string) {
    if (farmId && !/^[0-9a-f-]{36}$/i.test(farmId)) throw new BadRequestException('farmId inválido');
    return this.assignments.tagIndex(user.organizationId, farmId);
  }

  @Get('animals/:animalId/tags')
  @ApiOperation({ summary: 'Tags activos de un animal' })
  @ApiOkResponse({ type: RfidAssignmentResponseDto, isArray: true })
  animalTags(@Param('animalId') animalId: string, @CurrentUser() user: JwtPayload) {
    return this.assignments.animalTags(user.organizationId, animalId);
  }

  // ── Lectores / ubicaciones ──
  @Post('readers')
  @ApiOperation({ summary: 'Crear lector' })
  @ApiCreatedResponse({ type: RfidReaderResponseDto })
  createReader(@CurrentUser() user: JwtPayload, @Body() dto: CreateReaderDto) {
    return this.readers.createReader(user.organizationId, dto);
  }

  @Get('readers')
  @ApiOperation({ summary: 'Listar lectores' })
  @ApiOkResponse({ type: PaginatedRfidReaderResponseDto })
  listReaders(
    @CurrentUser() user: JwtPayload,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.readers.listReaders(
      user.organizationId,
      page ? +page : undefined,
      limit ? +limit : undefined,
    );
  }

  @Post('locations')
  @ApiOperation({ summary: 'Crear ubicación de lector (báscula/puerta/corral/manga)' })
  @ApiCreatedResponse({ type: RfidReaderLocationResponseDto })
  createLocation(@CurrentUser() user: JwtPayload, @Body() dto: CreateLocationDto) {
    return this.readers.createLocation(user.organizationId, dto);
  }

  @Post('readers/:readerId/heartbeat')
  @ApiOperation({ summary: 'Heartbeat de lector (mantiene ONLINE)' })
  @ApiCreatedResponse({ type: RfidHeartbeatResponseDto })
  heartbeat(
    @Param('readerId') readerId: string,
    @CurrentUser() user: JwtPayload,
    @Body() detail: HeartbeatDto,
  ) {
    return this.readers.heartbeat(user.organizationId, readerId, detail);
  }

  // ── Webhooks de fabricante (lectores fijos push) ──
  // El `vendor` se valida contra el enum (WebhookParamsDto). El body es
  // heterogéneo por fabricante y lo normaliza el adaptador, así que no pasa por
  // el whitelist global; aquí sólo se exige que sea un objeto/array no vacío.
  @Post('webhooks/:vendor/:readerId')
  @ApiOperation({ summary: 'Webhook de fabricante (Zebra/Gallagher/Allflex/Datamars/…)' })
  @ApiCreatedResponse({ type: RfidBatchIngestResponseDto })
  webhook(
    @Param() params: WebhookParamsDto,
    @CurrentUser() user: JwtPayload,
    @Headers() headers: Record<string, string>,
    @Body() body: unknown,
  ) {
    if (body == null || typeof body !== 'object') {
      throw new BadRequestException('Webhook body inválido');
    }
    return this.readers.processWebhook(user.organizationId, params.vendor, params.readerId, headers, body);
  }

  // ── Alertas ──
  @Get('alerts')
  @ApiOperation({ summary: 'Alertas RFID abiertas' })
  @ApiOkResponse({ type: PaginatedRfidAlertResponseDto })
  listAlerts(
    @CurrentUser() user: JwtPayload,
    @Query('all') all?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.alerts.list(
      user.organizationId,
      all !== 'true',
      page ? +page : undefined,
      limit ? +limit : undefined,
    );
  }

  // ── Analítica ──
  @Get('analytics/summary')
  @ApiOperation({ summary: 'Resumen global del módulo RFID' })
  @ApiOkResponse({ type: RfidSummaryResponseDto })
  summary(@CurrentUser() user: JwtPayload) {
    return this.analytics.summary(user.organizationId);
  }

  @Get('analytics/reads-per-day')
  @ApiOperation({ summary: 'Lecturas por día (últimos N días)' })
  @ApiOkResponse({ type: RfidReadsPerDayItemDto, isArray: true })
  readsPerDay(@CurrentUser() user: JwtPayload, @Query('days') days?: string) {
    return this.analytics.readsPerDay(user.organizationId, days ? +days : 30);
  }

  @Get('analytics/reads-per-reader')
  @ApiOperation({ summary: 'Lecturas por lector (últimos N días)' })
  @ApiOkResponse({ type: RfidReadsPerReaderItemDto, isArray: true })
  readsPerReader(@CurrentUser() user: JwtPayload, @Query('days') days?: string) {
    return this.analytics.readsPerReader(user.organizationId, days ? +days : 30);
  }

  @Get('analytics/most-detected')
  @ApiOperation({ summary: 'Animales más detectados (últimos N días)' })
  @ApiOkResponse({ type: RfidMostDetectedItemDto, isArray: true })
  mostDetected(@CurrentUser() user: JwtPayload, @Query('days') days?: string) {
    return this.analytics.mostDetected(user.organizationId, days ? +days : 30);
  }

  @Get('analytics/missing-animals')
  @ApiOperation({ summary: 'Animales activos sin lectura RFID en los últimos N días' })
  @ApiOkResponse({ type: RfidMissingAnimalItemDto, isArray: true })
  missing(@CurrentUser() user: JwtPayload, @Query('days') days?: string) {
    return this.analytics.missingAnimals(user.organizationId, days ? +days : 14);
  }
}
