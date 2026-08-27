import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import {
  AnimalEventType,
  RfidAlertType,
  RfidAlertSeverity,
  RfidCaptureMethod,
  RfidOperation,
  RfidReadOutcome,
} from '@agrotech/shared';
import { normalizeEpc } from '../lib/epc';
import { RfidResolverService } from './rfid-resolver.service';
import { RfidAlertService } from './rfid-alert.service';
import { EventStoreService } from '../../traceability/event-store.service';
import { WeightsService } from '../../weights/weights.service';

export interface IngestReadInput {
  epc: string;
  rawValue?: string;
  clientReadId?: string;
  readerId?: string;
  source: RfidCaptureMethod;
  occurredAt?: string;
  operation?: RfidOperation;
  telemetry?: Record<string, unknown>;
  weightKg?: number; // si la lectura viene de una báscula
  deviceId?: string;
}

export interface IngestResult {
  outcome: RfidReadOutcome;
  readEventId: string | null;
  animalId: string | null;
  tagId: string | null;
  deduplicated: boolean;
  sideEffects: string[];
}

/**
 * Pipeline central de ingesta de lecturas RFID:
 *   normaliza → idempotencia → antirrebote → resuelve identidad → registra hecho →
 *   enruta integración (báscula/potrero) → ancla trazabilidad → alertas.
 * Único punto de entrada para USB-HID, BLE, webhooks de fabricante y lectores fijos.
 */
@Injectable()
export class RfidIngestService {
  private readonly logger = new Logger(RfidIngestService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly resolver: RfidResolverService,
    private readonly alerts: RfidAlertService,
    private readonly eventStore: EventStoreService,
    private readonly weights: WeightsService,
  ) {}

  async ingest(organizationId: string, input: IngestReadInput, actorId?: string, ip?: string): Promise<IngestResult> {
    const occurredAt = input.occurredAt ? new Date(input.occurredAt) : new Date();
    const sideEffects: string[] = [];

    // 1) Idempotencia (offline / lector fijo reenvía)
    if (input.clientReadId) {
      const existing = await this.prisma.rfidReadEvent.findFirst({
        where: { organizationId, clientReadId: input.clientReadId },
        select: { id: true, animalId: true, tagId: true, outcome: true },
      });
      if (existing) {
        return {
          outcome: existing.outcome as RfidReadOutcome,
          readEventId: existing.id,
          animalId: existing.animalId,
          tagId: existing.tagId,
          deduplicated: true,
          sideEffects: ['dedup:clientReadId'],
        };
      }
    }

    // 2) Normalización + validación
    const norm = normalizeEpc(input.epc);
    const epc = norm.epc || input.epc;
    const reader = input.readerId
      ? await this.prisma.rfidReader.findFirst({ where: { id: input.readerId, organizationId } })
      : null;

    if (!norm.valid) {
      const ev = await this.record(organizationId, { epc, input, occurredAt, outcome: RfidReadOutcome.INVALID, actorId, ip, locationId: reader?.locationId });
      await this.alerts.raise(organizationId, {
        type: RfidAlertType.UNKNOWN_TAG,
        severity: RfidAlertSeverity.INFO,
        epc,
        readerId: input.readerId,
        message: `Lectura inválida: ${norm.reason ?? 'formato no reconocido'} (${input.rawValue ?? epc})`,
        dedupeKey: `invalid:${epc}:${occurredAt.toISOString().slice(0, 13)}`,
      });
      return { outcome: RfidReadOutcome.INVALID, readEventId: ev.id, animalId: null, tagId: null, deduplicated: false, sideEffects };
    }

    // 3) Antirrebote (lectores fijos)
    //
    // El antirrebote existe porque un lector fijo dispara la misma chapeta muchas
    // veces mientras el animal está bajo la antena: sin él, un paso por la manga
    // deja veinte lecturas idénticas.
    //
    // PERO no puede tragarse una lectura que TRAE DATOS NUEVOS. En una manga
    // real el lector detecta al animal al entrar y la báscula estabiliza y manda
    // el peso dos o tres segundos después — dentro de la ventana. Descartarla
    // por rebote perdía el pesaje en silencio, que es justo el gesto que este
    // módulo promete: leer y pesar de una sola pasada.
    const carriesPayload = input.weightKg !== undefined && input.weightKg !== null;
    if (
      reader &&
      !carriesPayload &&
      (await this.resolver.isDebounced(reader.id, epc, reader.debounceSeconds))
    ) {
      const ev = await this.record(organizationId, { epc, input, occurredAt, outcome: RfidReadOutcome.DUPLICATE, actorId, ip, locationId: reader.locationId });
      return { outcome: RfidReadOutcome.DUPLICATE, readEventId: ev.id, animalId: null, tagId: null, deduplicated: true, sideEffects: ['debounce'] };
    }

    // 4) Resolver identidad (en el instante de la lectura — coherente con sync offline)
    const id = await this.resolver.resolve(organizationId, epc, input.occurredAt ? occurredAt : undefined);
    let outcome: RfidReadOutcome = RfidReadOutcome.RESOLVED;
    if (!id.known) outcome = RfidReadOutcome.UNKNOWN_TAG;
    else if (!id.assigned) outcome = RfidReadOutcome.UNASSIGNED;

    // 5) Registrar el hecho
    const readEvent = await this.record(organizationId, {
      epc,
      input,
      occurredAt,
      outcome,
      actorId,
      ip,
      tagId: id.tagId,
      animalId: id.animalId,
      locationId: reader?.locationId,
    });

    // 6) Telemetría → tag (batería, last seen)
    if (id.tagId) {
      const battery = (input.telemetry?.battery as number) ?? null;
      await this.prisma.rfidTag.update({
        where: { id: id.tagId },
        data: { lastSeenAt: occurredAt, ...(battery != null ? { batteryPct: Math.round(battery) } : {}) },
      });
      if (battery != null && battery <= 15) {
        await this.alerts.raise(organizationId, {
          type: RfidAlertType.LOW_BATTERY,
          epc,
          message: `Batería baja (${battery}%) en tag ${epc}`,
          dedupeKey: `low-batt:${id.tagId}`,
        });
      }
    }

    // 7) Alertas por outcome
    if (outcome === RfidReadOutcome.UNKNOWN_TAG) {
      await this.alerts.raise(organizationId, {
        type: RfidAlertType.UNKNOWN_TAG,
        epc,
        readerId: input.readerId,
        message: `Tag desconocido leído: ${epc}. Asígnelo a un animal.`,
        dedupeKey: `unknown:${epc}`,
      });
    }

    // 8) Integración por operación (solo si resolvió a un animal)
    if (id.animalId && outcome === RfidReadOutcome.RESOLVED) {
      await this.route(organizationId, id.animalId, readEvent.id, input, occurredAt, actorId, sideEffects);
    }

    return {
      outcome,
      readEventId: readEvent.id,
      animalId: id.animalId,
      tagId: id.tagId,
      deduplicated: false,
      sideEffects,
    };
  }

  /** Enrutamiento de integración con módulos según la operación. */
  private async route(
    organizationId: string,
    animalId: string,
    readEventId: string,
    input: IngestReadInput,
    occurredAt: Date,
    actorId: string | undefined,
    sideEffects: string[],
  ) {
    const op = input.operation;

    // Báscula → registrar peso (WeightsService calcula GMD) y anclar trazabilidad
    if (op === RfidOperation.WEIGHING && typeof input.weightKg === 'number') {
      await this.weights.registerWeight(organizationId, {
        animalId,
        weightKg: input.weightKg,
        weightDate: occurredAt.toISOString().slice(0, 10),
        notes: `Pesaje automático RFID (lectura ${readEventId})`,
      });
      sideEffects.push('weight:registered');
      return;
    }

    // Paso por potrero → evento de ubicación (entrada/salida) en el event store
    if (op === RfidOperation.PADDOCK_IO) {
      const ev = await this.eventStore.append(
        organizationId,
        {
          animalId,
          eventType: AnimalEventType.TRANSFER,
          occurredAt: occurredAt.toISOString(),
          data: { kind: 'RFID_PADDOCK_IO', readEventId, locationId: input.readerId },
          notes: 'Paso por punto de control RFID',
          source: undefined,
        },
        actorId,
      );
      await this.prisma.rfidReadEvent.update({ where: { id: readEventId }, data: { animalEventId: ev.event.id } });
      sideEffects.push('paddock:io');
      return;
    }

    // LOOKUP / INVENTORY / HEALTH / REPRO → solo deja el RfidReadEvent (ya auditable);
    // las acciones de salud/repro las dispara la UI reutilizando sus servicios.
  }

  /** Inserta el RfidReadEvent (el hecho). */
  private async record(
    organizationId: string,
    p: {
      epc: string;
      input: IngestReadInput;
      occurredAt: Date;
      outcome: RfidReadOutcome;
      actorId?: string;
      ip?: string;
      tagId?: string | null;
      animalId?: string | null;
      locationId?: string | null;
    },
  ) {
    try {
      return await this.prisma.rfidReadEvent.create({
        data: {
          organizationId,
          clientReadId: p.input.clientReadId,
          epc: p.epc,
          tagId: p.tagId ?? undefined,
          animalId: p.animalId ?? undefined,
          readerId: p.input.readerId,
          locationId: p.locationId ?? undefined,
          source: p.input.source,
          occurredAt: p.occurredAt,
          outcome: p.outcome,
          operation: p.input.operation,
          telemetry: (p.input.telemetry ?? undefined) as object | undefined,
          actorId: p.actorId,
          deviceId: p.input.deviceId,
          ipAddress: p.ip,
        },
      });
    } catch (e: any) {
      // Carrera de idempotencia: ya existe ese clientReadId
      if (e.code === 'P2002' && p.input.clientReadId) {
        const existing = await this.prisma.rfidReadEvent.findFirstOrThrow({
          where: { organizationId, clientReadId: p.input.clientReadId },
        });
        return existing;
      }
      // FK obsoleta (tag/animal eliminado fuera de banda o caché vieja): registrar
      // el hecho como tag desconocido en vez de fallar la request.
      if (e.code === 'P2003') {
        if (p.tagId) await this.resolver.invalidate(organizationId, p.epc).catch(() => undefined);
        return this.prisma.rfidReadEvent.create({
          data: {
            organizationId,
            clientReadId: p.input.clientReadId,
            epc: p.epc,
            readerId: p.input.readerId,
            locationId: p.locationId ?? undefined,
            source: p.input.source,
            occurredAt: p.occurredAt,
            outcome: RfidReadOutcome.UNKNOWN_TAG,
            operation: p.input.operation,
            telemetry: (p.input.telemetry ?? undefined) as object | undefined,
            actorId: p.actorId,
            deviceId: p.input.deviceId,
            ipAddress: p.ip,
          },
        });
      }
      throw e;
    }
  }

  /** Ingesta por lotes (sync offline / lectores fijos). */
  async ingestBatch(organizationId: string, reads: IngestReadInput[], actorId?: string, ip?: string) {
    const results: IngestResult[] = [];
    for (const r of reads) {
      try {
        results.push(await this.ingest(organizationId, r, actorId, ip));
      } catch (e) {
        this.logger.error(`Falló ingest de ${r.epc}: ${(e as Error).message}`);
      }
    }
    const summary = results.reduce<Record<string, number>>((acc, r) => {
      acc[r.outcome] = (acc[r.outcome] ?? 0) + 1;
      return acc;
    }, {});
    return { processed: results.length, summary, results };
  }
}
