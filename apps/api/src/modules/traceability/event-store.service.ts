import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AnimalEventType, EventSource } from '@agrotech/shared';
import {
  applyAnimalEvent,
  initialAnimalState,
  reduceAnimal,
  AnimalState,
  REDUCER_VERSION,
  MinimalEvent,
} from './apply-animal-event';

const SNAPSHOT_EVERY = 50;

export interface AppendEventInput {
  animalId: string;
  eventType: AnimalEventType;
  occurredAt?: string; // default: ahora
  data?: Record<string, unknown>;
  notes?: string;
  source?: EventSource;
  deviceId?: string;
  correlationId?: string;
  causationId?: string;
  idempotencyKey?: string;
  schemaVersion?: number;
}

@Injectable()
export class EventStoreService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Verifica que el animal pertenezca a la organización. Sin esto, conociendo un
   * UUID se podían leer/anexar eventos del log inmutable de OTRO tenant (IDOR).
   */
  private async assertAnimalInOrg(organizationId: string, animalId: string): Promise<void> {
    const animal = await this.prisma.animal.findFirst({
      where: { id: animalId, organizationId },
      select: { id: true },
    });
    if (!animal) throw new NotFoundException('Animal no encontrado');
  }

  /**
   * Anexa un evento al log (append-only). El trigger de BD asigna sequence + hash.
   * Idempotente por (organizationId, idempotencyKey). Crea snapshot cada N eventos.
   */
  async append(organizationId: string, input: AppendEventInput, actorId?: string, ip?: string) {
    await this.assertAnimalInOrg(organizationId, input.animalId);

    if (input.idempotencyKey) {
      const existing = await this.prisma.animalEvent.findFirst({
        where: { organizationId, idempotencyKey: input.idempotencyKey },
      });
      if (existing) return { event: existing, deduplicated: true };
    }

    const event = await this.prisma.animalEvent.create({
      data: {
        organizationId,
        animalId: input.animalId,
        eventType: input.eventType,
        schemaVersion: input.schemaVersion ?? 1,
        eventDate: input.occurredAt ? new Date(input.occurredAt) : new Date(),
        data: (input.data ?? {}) as object,
        notes: input.notes,
        createdById: actorId,
        source: input.source ?? EventSource.WEB,
        deviceId: input.deviceId,
        correlationId: input.correlationId,
        causationId: input.causationId,
        ipAddress: ip,
        idempotencyKey: input.idempotencyKey,
      },
    });

    // Snapshot periódico
    if (event.sequence && event.sequence % SNAPSHOT_EVERY === 0) {
      await this.createSnapshot(organizationId, input.animalId);
    }

    return { event, deduplicated: false };
  }

  /** Eventos de un animal ordenados por sequence (orden de anexado). */
  private async events(animalId: string, fromSequence = 0): Promise<MinimalEvent[]> {
    const rows = await this.prisma.animalEvent.findMany({
      where: { animalId, sequence: { gt: fromSequence } },
      orderBy: { sequence: 'asc' },
      select: { eventType: true, eventDate: true, data: true },
    });
    return rows.map((r) => ({ eventType: r.eventType, eventDate: r.eventDate, data: r.data }));
  }

  /** Rehidrata el agregado: snapshot más reciente + replay de la cola. */
  async loadAggregate(animalId: string): Promise<{ state: AnimalState; sequence: number }> {
    const snap = await this.prisma.animalSnapshot.findFirst({
      where: { animalId, reducerVersion: REDUCER_VERSION },
      orderBy: { sequence: 'desc' },
    });
    let state = snap ? (snap.state as unknown as AnimalState) : initialAnimalState();
    const fromSeq = snap?.sequence ?? 0;
    const tail = await this.events(animalId, fromSeq);
    state = tail.reduce(applyAnimalEvent, state);
    const last = await this.prisma.animalEvent.findFirst({
      where: { animalId },
      orderBy: { sequence: 'desc' },
      select: { sequence: true },
    });
    return { state, sequence: last?.sequence ?? 0 };
  }

  /** Estado del animal en un punto del tiempo (replay hasta occurredAt ≤ date). */
  async stateAt(organizationId: string, animalId: string, date: string): Promise<AnimalState> {
    await this.assertAnimalInOrg(organizationId, animalId);
    const rows = await this.prisma.animalEvent.findMany({
      where: { animalId, eventDate: { lte: new Date(date) } },
      orderBy: { sequence: 'asc' },
      select: { eventType: true, eventDate: true, data: true },
    });
    return reduceAnimal(rows.map((r) => ({ eventType: r.eventType, eventDate: r.eventDate, data: r.data })));
  }

  /** Crea/actualiza el snapshot del estado actual del agregado. */
  async createSnapshot(organizationId: string, animalId: string) {
    const { state, sequence } = await this.loadAggregate(animalId);
    if (sequence === 0) return null;
    return this.prisma.animalSnapshot.upsert({
      where: { animalId_sequence: { animalId, sequence } },
      create: { organizationId, animalId, sequence, state: state as object, reducerVersion: REDUCER_VERSION },
      update: { state: state as object, reducerVersion: REDUCER_VERSION },
    });
  }

  /**
   * Verifica la cadena de integridad del animal recomputando los hashes en SQL con
   * la MISMA fórmula del trigger (pgcrypto + data::text). Detecta tanto alteración de
   * contenido (hash ≠ recomputado) como ruptura de encadenamiento (prev_hash).
   */
  async verifyChain(organizationId: string, animalId: string) {
    await this.assertAnimalInOrg(organizationId, animalId);
    const rows = await this.prisma.$queryRawUnsafe<
      { sequence: number; content_ok: boolean; link_ok: boolean }[]
    >(
      `
      WITH RECURSIVE chain AS (
        SELECT id, sequence, prev_hash, hash,
               encode(digest(coalesce(prev_hash,'') || id::text || event_type::text
                 || event_date::text || data::text, 'sha256'), 'hex') AS calc,
               NULL::text AS expected_prev
        FROM animal_events WHERE animal_id = $1::uuid AND sequence = 1
        UNION ALL
        SELECT e.id, e.sequence, e.prev_hash, e.hash,
               encode(digest(coalesce(e.prev_hash,'') || e.id::text || e.event_type::text
                 || e.event_date::text || e.data::text, 'sha256'), 'hex'),
               c.hash
        FROM animal_events e
        JOIN chain c ON e.animal_id = $1::uuid AND e.sequence = c.sequence + 1
      )
      SELECT sequence,
             (hash = calc) AS content_ok,
             (coalesce(prev_hash,'') = coalesce(expected_prev,'')) AS link_ok
      FROM chain ORDER BY sequence
      `,
      animalId,
    );

    const broken = rows
      .filter((r) => !r.content_ok || !r.link_ok)
      .map((r) => ({
        sequence: r.sequence,
        reason: !r.content_ok ? 'contenido alterado (hash no coincide)' : 'encadenamiento roto (prev_hash)',
      }));

    return { animalId, events: rows.length, intact: broken.length === 0, broken };
  }
}
