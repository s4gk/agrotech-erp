import { Controller, Post, Get, Body, Param, Query, UseGuards, Req } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiOkResponse, ApiCreatedResponse } from '@nestjs/swagger';
import { TraceabilityService } from './traceability.service';
import { EventStoreService } from './event-store.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtPayload } from '../auth/interfaces/jwt-payload.interface';
import { AppendEventDto, CorrectEventDto } from './dto/traceability.dto';
import { EventCategory } from './event-presenter';
import { AppendResultResponseDto } from './dto/responses/append-result.response';
import { TimelineResponseDto } from './dto/responses/timeline-entry.response';
import { ClinicalHistoryResponseDto } from './dto/responses/clinical-history.response';
import { AnimalStateResponseDto } from './dto/responses/animal-state.response';
import { VerifyChainResponseDto } from './dto/responses/verify-chain.response';
import { AnimalSnapshotResponseDto } from './dto/responses/animal-snapshot.response';
import { ReconcileResponseDto } from './dto/responses/reconcile.response';
import { AuditEventResponseDto } from './dto/responses/audit-event.response';

@ApiTags('Traceability')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller({ path: 'traceability', version: '1' })
export class TraceabilityController {
  constructor(
    private readonly service: TraceabilityService,
    private readonly store: EventStoreService,
  ) {}

  @Post('events')
  @ApiOperation({ summary: 'Anexar un evento al log (append-only, idempotente)' })
  @ApiCreatedResponse({ type: AppendResultResponseDto })
  append(@CurrentUser() user: JwtPayload, @Body() dto: AppendEventDto, @Req() req: any) {
    return this.store.append(user.organizationId, dto, user.sub, req.ip);
  }

  @Get('animals/:animalId/timeline')
  @ApiOperation({ summary: 'Línea temporal unificada del animal' })
  @ApiOkResponse({ type: TimelineResponseDto })
  timeline(
    @Param('animalId') animalId: string,
    @CurrentUser() user: JwtPayload,
    @Query('category') category?: EventCategory,
    @Query('eventType') eventType?: string,
    @Query('limit') limit?: string,
    @Query('cursorSeq') cursorSeq?: string,
  ) {
    return this.service.timeline(user.organizationId, animalId, {
      category,
      eventType,
      limit: limit ? +limit : undefined,
      cursorSeq: cursorSeq ? +cursorSeq : undefined,
    });
  }

  @Get('animals/:animalId/clinical-history')
  @ApiOperation({ summary: 'Historia clínica completa (estado derivado + timeline)' })
  @ApiOkResponse({ type: ClinicalHistoryResponseDto })
  clinicalHistory(@Param('animalId') animalId: string, @CurrentUser() user: JwtPayload) {
    return this.service.clinicalHistory(user.organizationId, animalId);
  }

  @Get('animals/:animalId/state-at')
  @ApiOperation({ summary: 'Estado del animal en un punto del tiempo (replay)' })
  @ApiOkResponse({ type: AnimalStateResponseDto })
  stateAt(
    @Param('animalId') animalId: string,
    @Query('date') date: string,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.store.stateAt(user.organizationId, animalId, date);
  }

  @Get('animals/:animalId/verify-chain')
  @ApiOperation({ summary: 'Verificar integridad de la cadena de hash (tamper-evidence)' })
  @ApiOkResponse({ type: VerifyChainResponseDto })
  verifyChain(@Param('animalId') animalId: string, @CurrentUser() user: JwtPayload) {
    return this.store.verifyChain(user.organizationId, animalId);
  }

  @Post('animals/:animalId/snapshot')
  @ApiOperation({ summary: 'Forzar snapshot del agregado' })
  @ApiCreatedResponse({ type: AnimalSnapshotResponseDto })
  snapshot(@Param('animalId') animalId: string, @CurrentUser() user: JwtPayload) {
    return this.store.createSnapshot(user.organizationId, animalId);
  }

  @Get('animals/:animalId/reconcile')
  @ApiOperation({ summary: 'Reconciliar estado derivado vs proyección viva' })
  @ApiOkResponse({ type: ReconcileResponseDto })
  reconcile(@Param('animalId') animalId: string, @CurrentUser() user: JwtPayload) {
    return this.service.reconcile(user.organizationId, animalId);
  }

  @Post('events/:eventId/correct')
  @ApiOperation({ summary: 'Corregir un evento por compensación (no edita ni borra)' })
  @ApiCreatedResponse({ type: AppendResultResponseDto })
  correct(
    @Param('eventId') eventId: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: CorrectEventDto,
  ) {
    return this.service.correctEvent(user.organizationId, eventId, dto, user.sub);
  }

  @Get('audit')
  @ApiOperation({ summary: 'Auditoría: eventos creados por un usuario' })
  @ApiOkResponse({ type: AuditEventResponseDto, isArray: true })
  audit(
    @CurrentUser() user: JwtPayload,
    @Query('actorId') actorId: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.service.auditByActor(user.organizationId, actorId ?? user.sub, from, to);
  }
}
