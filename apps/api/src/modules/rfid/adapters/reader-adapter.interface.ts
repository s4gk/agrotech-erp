import { RfidVendor } from '@agrotech/shared';

/** Lectura normalizada que produce cualquier adaptador de fabricante. */
export interface NormalizedRead {
  rawValue: string;
  epc: string; // ya normalizado (15 díg) cuando es posible
  occurredAt: string; // ISO
  readerSerial?: string;
  telemetry?: { rssi?: number; battery?: number; temperatureC?: number; activityIndex?: number };
  clientReadId?: string;
}

export interface ReaderConfig {
  endpoint?: string;
  apiKey?: string;
  hmacSecret?: string;
  fieldMap?: Record<string, string>;
  [k: string]: unknown;
}

export interface HealthStatus {
  ok: boolean;
  detail?: string;
}

/**
 * Contrato común para integrar lectores/middleware de fabricantes.
 * Añadir un fabricante nuevo = implementar esta interfaz y registrarla.
 */
export interface RfidReaderAdapter {
  vendor: RfidVendor;
  testConnection(cfg: ReaderConfig): Promise<HealthStatus>;
  /** Pull: el ERP consulta el lector/middleware del fabricante. */
  pullReads?(cfg: ReaderConfig, since: Date): Promise<NormalizedRead[]>;
  /** Push: el fabricante hace webhook al ERP; este método valida y normaliza el payload. */
  parseWebhook?(headers: Record<string, string>, body: unknown): NormalizedRead[];
}
