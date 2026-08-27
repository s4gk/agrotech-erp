import { Inject, Injectable, Logger } from '@nestjs/common';
import type Redis from 'ioredis';
import type { SessionStore, StoredPending, Turn } from '@s4gk/wa-agent';
import { REDIS_CLIENT } from '../../../config/redis.module';

/**
 * Persistencia de sesión del agente sobre Redis.
 *
 * En memoria no sirve aquí: el backend corre bajo PM2 y se reinicia en cada
 * deploy. Con el store en memoria, un reinicio a mitad de una confirmación deja
 * al usuario habiendo dicho "sí" a una acción que el proceso ya no recuerda —
 * y el bot contesta como si no hubiera pasado nada.
 *
 * Todo lo que se guarda caduca solo: una conversación olvidada no debe ocupar
 * memoria para siempre, y una acción pendiente vieja no debe poder ejecutarse
 * horas después de que la persona la pidió.
 */
@Injectable()
export class RedisSessionStore implements SessionStore {
  private readonly logger = new Logger(RedisSessionStore.name);

  /** 2 h sin actividad y la conversación se reinicia. */
  private readonly historyTtlSec = 2 * 60 * 60;
  /**
   * 10 min para confirmar una escritura. Más allá, lo más probable es que la
   * persona ya no recuerde qué estaba confirmando; ejecutarlo sería una sorpresa.
   */
  private readonly pendingTtlSec = 10 * 60;
  /** Ventana de deduplicación de mensajes entrantes. */
  private readonly seenTtlSec = 10 * 60;

  constructor(@Inject(REDIS_CLIENT) private readonly redis: Redis) {}

  private histKey(k: string) { return `wa:v2:hist:${k}`; }
  private pendKey(k: string) { return `wa:v2:pend:${k}`; }
  private seenKey(id: string) { return `wa:v2:seen:${id}`; }

  async getHistory(convKey: string): Promise<Turn[]> {
    try {
      const raw = await this.redis.get(this.histKey(convKey));
      return raw ? (JSON.parse(raw) as Turn[]) : [];
    } catch (err) {
      // Un historial ilegible no puede tumbar la conversación: se empieza de cero.
      this.logger.warn(`Historial ilegible de ${convKey}: ${(err as Error).message}`);
      return [];
    }
  }

  async setHistory(convKey: string, turns: Turn[]): Promise<void> {
    await this.redis.set(
      this.histKey(convKey),
      JSON.stringify(turns),
      'EX',
      this.historyTtlSec,
    );
  }

  async getPending(convKey: string): Promise<StoredPending | null> {
    try {
      const raw = await this.redis.get(this.pendKey(convKey));
      return raw ? (JSON.parse(raw) as StoredPending) : null;
    } catch {
      return null;
    }
  }

  async setPending(convKey: string, pending: StoredPending | null): Promise<void> {
    if (!pending) {
      await this.redis.del(this.pendKey(convKey));
      return;
    }
    await this.redis.set(
      this.pendKey(convKey),
      JSON.stringify(pending),
      'EX',
      this.pendingTtlSec,
    );
  }

  /**
   * Deduplicación. `SET NX` es atómico: si dos webhooks del mismo mensaje entran
   * a la vez (Twilio reintenta), solo uno gana la clave y el otro se descarta.
   * Un `GET` seguido de `SET` dejaría pasar los dos.
   */
  async seen(messageId: string): Promise<boolean> {
    const ok = await this.redis.set(this.seenKey(messageId), '1', 'EX', this.seenTtlSec, 'NX');
    return ok === null;
  }
}
