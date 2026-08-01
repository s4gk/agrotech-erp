import { Injectable, Logger } from '@nestjs/common';
import { RfidVendor } from '@agrotech/shared';
import { RfidReaderAdapter, NormalizedRead, ReaderConfig, HealthStatus } from './reader-adapter.interface';
import { normalizeEpc } from '../lib/epc';

/**
 * Adaptadores de fabricante. Los webhooks de paneles/básculas fijas hacen POST con
 * formatos distintos; cada adaptador normaliza al `NormalizedRead` común. Sin SDK de
 * hardware en este entorno: se implementa el parseo/normalización y los puntos de
 * extensión; `pullReads` queda listo para conectar el endpoint real del fabricante.
 */

function pick(obj: any, ...keys: string[]): any {
  for (const k of keys) if (obj?.[k] != null) return obj[k];
  return undefined;
}

abstract class BaseAdapter implements RfidReaderAdapter {
  abstract vendor: RfidVendor;
  protected readonly logger = new Logger(this.constructor.name);

  async testConnection(cfg: ReaderConfig): Promise<HealthStatus> {
    return { ok: !!cfg.endpoint, detail: cfg.endpoint ? 'config presente' : 'sin endpoint' };
  }

  /** Normaliza una lista cruda de lecturas con un mapeo de campos flexible. */
  protected normalizeList(items: any[], cfg?: ReaderConfig): NormalizedRead[] {
    const map = cfg?.fieldMap ?? {};
    const out: NormalizedRead[] = [];
    for (const it of items ?? []) {
      const raw = String(
        pick(it, map.epc ?? 'epc', 'tag', 'tagId', 'eid', 'rfid', 'id') ?? '',
      );
      if (!raw) continue;
      const norm = normalizeEpc(raw);
      out.push({
        rawValue: raw,
        epc: norm.epc || raw,
        occurredAt: String(pick(it, map.time ?? 'timestamp', 'time', 'readAt', 'date') ?? new Date().toISOString()),
        readerSerial: pick(it, map.reader ?? 'reader', 'readerSerial', 'antenna'),
        telemetry: {
          rssi: pick(it, 'rssi'),
          battery: pick(it, 'battery', 'batteryPct'),
          temperatureC: pick(it, 'temperatureC', 'temp'),
          activityIndex: pick(it, 'activity', 'activityIndex'),
        },
        clientReadId: pick(it, 'clientReadId', 'readId', 'uuid'),
      });
    }
    return out;
  }
}

@Injectable()
export class ZebraAdapter extends BaseAdapter {
  vendor = RfidVendor.ZEBRA;
  parseWebhook(_headers: Record<string, string>, body: any): NormalizedRead[] {
    // Zebra FX/RFD middleware: { data: [{ epc, peakRssi, firstSeenTimestamp }] }
    const items = Array.isArray(body?.data) ? body.data : Array.isArray(body) ? body : [body];
    return this.normalizeList(
      items.map((i: any) => ({ epc: i.epc, rssi: i.peakRssi, timestamp: i.firstSeenTimestamp })),
    );
  }
}

@Injectable()
export class GallagherAdapter extends BaseAdapter {
  vendor = RfidVendor.GALLAGHER;
  parseWebhook(_headers: Record<string, string>, body: any): NormalizedRead[] {
    // Gallagher TWR/EID weigh: { sessions: [{ eid, weightKg, dateTime }] }
    const items = Array.isArray(body?.sessions) ? body.sessions : Array.isArray(body) ? body : [body];
    return this.normalizeList(
      items.map((i: any) => ({ epc: i.eid ?? i.tag, timestamp: i.dateTime, ...i })),
    );
  }
}

@Injectable()
export class AllflexAdapter extends BaseAdapter {
  vendor = RfidVendor.ALLFLEX;
  parseWebhook(_headers: Record<string, string>, body: any): NormalizedRead[] {
    const items = Array.isArray(body?.readings) ? body.readings : Array.isArray(body) ? body : [body];
    return this.normalizeList(items);
  }
}

@Injectable()
export class DatamarsAdapter extends BaseAdapter {
  vendor = RfidVendor.DATAMARS;
  parseWebhook(_headers: Record<string, string>, body: any): NormalizedRead[] {
    const items = Array.isArray(body?.tags) ? body.tags : Array.isArray(body) ? body : [body];
    return this.normalizeList(items);
  }
}

@Injectable()
export class GenericAdapter extends BaseAdapter {
  vendor = RfidVendor.GENERIC;
  parseWebhook(_headers: Record<string, string>, body: any): NormalizedRead[] {
    const items = Array.isArray(body) ? body : [body];
    return this.normalizeList(items);
  }
}

/** Registry extensible: añadir un fabricante = registrar su adaptador aquí. */
@Injectable()
export class RfidAdapterRegistry {
  private readonly adapters = new Map<string, RfidReaderAdapter>();

  constructor(
    zebra: ZebraAdapter,
    gallagher: GallagherAdapter,
    allflex: AllflexAdapter,
    datamars: DatamarsAdapter,
    generic: GenericAdapter,
  ) {
    [zebra, gallagher, allflex, datamars, generic].forEach((a) => this.register(a));
  }

  register(adapter: RfidReaderAdapter) {
    this.adapters.set(adapter.vendor, adapter);
  }

  get(vendor: string): RfidReaderAdapter {
    return this.adapters.get(vendor) ?? this.adapters.get(RfidVendor.GENERIC)!;
  }

  vendors(): string[] {
    return [...this.adapters.keys()];
  }
}
