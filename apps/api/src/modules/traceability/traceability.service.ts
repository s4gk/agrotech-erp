import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AnimalEventType } from '@agrotech/shared';
import { EventStoreService } from './event-store.service';
import { presentEvent, categoryOf, TimelineEntry, EventCategory } from './event-presenter';

@Injectable()
export class TraceabilityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly store: EventStoreService,
  ) {}

  /**
   * Línea temporal unificada del animal (la "historia clínica"), ordenada por fecha real.
   * Paginación por cursor (occurredAt+sequence). Filtro opcional por categoría/tipo.
   */
  async timeline(
    organizationId: string,
    animalId: string,
    opts: { category?: EventCategory; eventType?: string; limit?: number; cursorSeq?: number } = {},
  ) {
    const limit = Math.min(opts.limit ?? 100, 500);
    const rows = await this.prisma.animalEvent.findMany({
      where: {
        organizationId,
        animalId,
        ...(opts.eventType ? { eventType: opts.eventType as AnimalEventType } : {}),
        ...(opts.cursorSeq ? { sequence: { lt: opts.cursorSeq } } : {}),
      },
      orderBy: { sequence: 'desc' },
      take: limit + 1,
      select: {
        id: true,
        sequence: true,
        eventType: true,
        eventDate: true,
        createdAt: true,
        source: true,
        createdById: true,
        notes: true,
        data: true,
        causationId: true,
      },
    });

    // Marcar eventos corregidos (referenciados por un EVENT_CORRECTED via causationId)
    const correctedIds = new Set(
      rows.filter((r) => r.eventType === AnimalEventType.EVENT_CORRECTED && r.causationId).map((r) => r.causationId!),
    );

    let entries: TimelineEntry[] = rows.map((r) => {
      const e = presentEvent(r);
      if (correctedIds.has(r.id)) e.corrected = true;
      return e;
    });

    let nextCursor: number | null = null;
    if (entries.length > limit) {
      const last = entries[limit - 1];
      nextCursor = last.sequence;
      entries = entries.slice(0, limit);
    }

    const filtered = opts.category ? entries.filter((e) => e.category === opts.category) : entries;
    return { entries: filtered, nextCursor };
  }

  /** Historia clínica completa: estado actual + resumen + timeline por categorías. */
  async clinicalHistory(organizationId: string, animalId: string) {
    const animal = await this.prisma.animal.findFirst({
      where: { id: animalId, organizationId },
      select: {
        id: true, name: true, officialTag: true, privateTag: true, breed: true, sex: true,
        birthDate: true, farmId: true,
      },
    });
    if (!animal) throw new NotFoundException('Animal no encontrado');

    const { state, sequence } = await this.store.loadAggregate(animalId);

    // Conteo por categoría
    const all = await this.prisma.animalEvent.findMany({
      where: { organizationId, animalId },
      orderBy: { sequence: 'asc' },
      select: { eventType: true },
    });
    const byCategory: Record<string, number> = {};
    for (const e of all) {
      const c = categoryOf(e.eventType);
      byCategory[c] = (byCategory[c] ?? 0) + 1;
    }

    const recent = await this.timeline(organizationId, animalId, { limit: 50 });

    return {
      animal,
      derivedState: state,
      totalEvents: sequence,
      eventsByCategory: byCategory,
      timeline: recent.entries,
      nextCursor: recent.nextCursor,
    };
  }

  /**
   * Corrección por compensación: NUNCA edita/borra. Registra un EVENT_CORRECTED que
   * referencia (causationId) al evento erróneo y aporta el valor correcto.
   */
  async correctEvent(
    organizationId: string,
    correctedEventId: string,
    payload: { reason: string; corrected?: Record<string, unknown> },
    actorId?: string,
  ) {
    const original = await this.prisma.animalEvent.findFirst({
      where: { id: correctedEventId, organizationId },
    });
    if (!original) throw new NotFoundException('Evento a corregir no encontrado');

    return this.store.append(
      organizationId,
      {
        animalId: original.animalId,
        eventType: AnimalEventType.EVENT_CORRECTED,
        data: { reason: payload.reason, corrected: payload.corrected ?? {}, originalType: original.eventType },
        causationId: correctedEventId,
        notes: payload.reason,
      },
      actorId,
    );
  }

  /** Auditoría: eventos creados por un usuario en un rango. */
  async auditByActor(organizationId: string, actorId: string, from?: string, to?: string) {
    return this.prisma.animalEvent.findMany({
      where: {
        organizationId,
        createdById: actorId,
        ...(from || to
          ? { createdAt: { ...(from && { gte: new Date(from) }), ...(to && { lte: new Date(to) }) } }
          : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 500,
      select: { id: true, animalId: true, eventType: true, eventDate: true, createdAt: true, source: true, ipAddress: true },
    });
  }

  /** Reconciliación: compara el estado derivado (reductor) con la proyección viva `animals`. */
  async reconcile(organizationId: string, animalId: string) {
    const { state } = await this.store.loadAggregate(animalId);
    const animal = await this.prisma.animal.findFirst({
      where: { id: animalId, organizationId },
      select: { currentWeightKg: true, femaleStatus: true, isActive: true },
    });
    if (!animal) throw new NotFoundException('Animal no encontrado');

    const projWeight = animal.currentWeightKg != null ? Number(animal.currentWeightKg) : null;
    const diffs: { field: string; derived: unknown; projection: unknown }[] = [];
    if (state.currentWeightKg !== projWeight) {
      diffs.push({ field: 'currentWeightKg', derived: state.currentWeightKg, projection: projWeight });
    }
    return { animalId, consistent: diffs.length === 0, diffs, derivedState: state };
  }
}
