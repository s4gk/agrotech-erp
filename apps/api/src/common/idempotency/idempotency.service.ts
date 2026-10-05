import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

/**
 * Registro de escrituras ya hechas, por `clientRequestId`.
 *
 * El problema que resuelve es concreto: en el potrero la señal se cae JUSTO
 * después de que el servidor guardó el pesaje pero antes de que la respuesta
 * llegue al teléfono. La cola offline no puede distinguir eso de "no llegó",
 * así que lo vuelve a mandar. Sin esto, cada reintento era un pesaje
 * duplicado; con esto, el segundo envío recibe la misma respuesta que el
 * primero y no se escribe nada nuevo.
 */
export type BeginResult =
  | { kind: 'new' }
  | { kind: 'replay'; body: unknown }
  | { kind: 'in-progress' }
  | { kind: 'mismatch' }
  | { kind: 'unavailable' };

/**
 * Una petición PENDING más vieja que esto se da por muerta (el proceso se
 * reinició a mitad, por ejemplo) y el siguiente intento la retoma. Debe ser
 * bastante más largo que la escritura más lenta que se encola.
 */
export const STALE_PENDING_MS = 2 * 60_000;

/** Cuánto se guardan las respuestas. La cola no reintenta más allá de días. */
const RETENTION_DAYS = 30;

@Injectable()
export class IdempotencyService {
  private readonly logger = new Logger('Idempotency');
  private avisoTablaFaltante = false;

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Reserva el id. Si ya existía, dice qué hacer con la petición repetida.
   * `intento` evita un bucle si alguien borra la fila entre el choque y la lectura.
   */
  async begin(
    organizationId: string,
    clientRequestId: string,
    method: string,
    path: string,
    intento = 0,
  ): Promise<BeginResult> {
    try {
      await this.prisma.clientRequest.create({
        data: { organizationId, clientRequestId, method, path, status: 'PENDING' },
      });
      return { kind: 'new' };
    } catch (e) {
      if (this.tablaFaltante(e)) return { kind: 'unavailable' };
      if (!(e instanceof Prisma.PrismaClientKnownRequestError) || e.code !== 'P2002') throw e;
    }

    const previa = await this.prisma.clientRequest.findUnique({
      where: { organizationId_clientRequestId: { organizationId, clientRequestId } },
    });
    if (!previa) {
      if (intento >= 1) return { kind: 'in-progress' };
      return this.begin(organizationId, clientRequestId, method, path, intento + 1);
    }
    if (previa.method !== method || previa.path !== path) return { kind: 'mismatch' };
    if (previa.status === 'DONE') return { kind: 'replay', body: previa.responseBody };

    // PENDING. Si es reciente, la primera petición sigue en curso: el cliente
    // debe esperar y reintentar (nunca ejecutar dos veces en paralelo).
    if (Date.now() - previa.createdAt.getTime() < STALE_PENDING_MS) return { kind: 'in-progress' };

    // Abandonada. Se retoma solo si nadie más la retomó en el mismo instante:
    // la condición sobre createdAt hace de cerrojo optimista.
    const { count } = await this.prisma.clientRequest.updateMany({
      where: { id: previa.id, status: 'PENDING', createdAt: previa.createdAt },
      data: { createdAt: new Date() },
    });
    return count === 1 ? { kind: 'new' } : { kind: 'in-progress' };
  }

  /** Guarda la respuesta para devolverla tal cual en los reintentos. */
  async complete(organizationId: string, clientRequestId: string, body: unknown): Promise<void> {
    try {
      await this.prisma.clientRequest.update({
        where: { organizationId_clientRequestId: { organizationId, clientRequestId } },
        data: {
          status: 'DONE',
          // Se guarda la forma JSON (Decimal → string, Date → ISO): es
          // exactamente lo que el cliente habría recibido la primera vez.
          responseBody: (body === undefined ? Prisma.JsonNull : JSON.parse(JSON.stringify(body))) as
            | Prisma.InputJsonValue
            | typeof Prisma.JsonNull,
          completedAt: new Date(),
        },
      });
    } catch (e) {
      // El dato YA se guardó; fallar aquí solo pierde la protección contra un
      // reintento futuro. No se le devuelve un error al ganadero por eso.
      this.logger.error(`No se pudo cerrar ${clientRequestId}`, e instanceof Error ? e.stack : String(e));
    }
  }

  /**
   * La escritura falló: se libera el id para que el reintento (con el dato
   * corregido o con el servidor recuperado) se ejecute de verdad.
   */
  async release(organizationId: string, clientRequestId: string): Promise<void> {
    try {
      await this.prisma.clientRequest.deleteMany({
        where: { organizationId, clientRequestId, status: 'PENDING' },
      });
    } catch (e) {
      this.logger.error(`No se pudo liberar ${clientRequestId}`, e instanceof Error ? e.stack : String(e));
    }
  }

  @Cron(CronExpression.EVERY_DAY_AT_3AM, { name: 'client-requests-purge' })
  async purge(): Promise<number> {
    const limite = new Date(Date.now() - RETENTION_DAYS * 24 * 60 * 60_000);
    try {
      const { count } = await this.prisma.clientRequest.deleteMany({ where: { createdAt: { lt: limite } } });
      return count;
    } catch (e) {
      if (this.tablaFaltante(e)) return 0;
      throw e;
    }
  }

  /**
   * El código puede llegar a producción antes que la migración. En ese caso se
   * sigue funcionando como antes (sin deduplicar) en vez de tumbar todas las
   * escrituras de la app con un 500.
   */
  private tablaFaltante(e: unknown): boolean {
    const falta = e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2021';
    if (falta && !this.avisoTablaFaltante) {
      this.avisoTablaFaltante = true;
      this.logger.warn('Tabla client_requests ausente: falta aplicar la migración; idempotencia desactivada');
    }
    return falta;
  }
}
