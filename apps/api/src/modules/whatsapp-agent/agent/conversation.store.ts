import { Inject, Injectable, Logger } from '@nestjs/common';
import type Redis from 'ioredis';
import { REDIS_CLIENT } from '../../../config/redis.module';

/** Un turno del historial conversacional, en el formato de mensajes de OpenAI. */
export interface ChatTurn {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content?: string | null;
  // Campos de function-calling (assistant emite tool_calls; tool responde a uno).
  tool_calls?: unknown;
  tool_call_id?: string;
  name?: string;
}

/**
 * Historial multi-turno e idempotencia, persistidos en Redis.
 *
 * ¿Por qué Redis y no memoria? El backend corre bajo PM2 y se reinicia en cada
 * deploy; mantener la conversación en Redis evita que el bot "olvide" el hilo a
 * mitad de una confirmación. El historial caduca por inactividad (TTL) y se
 * recorta a los últimos N turnos para acotar el coste de tokens.
 */
@Injectable()
export class ConversationStore {
  private readonly logger = new Logger(ConversationStore.name);

  /** Turnos máximos que conservamos (sin contar el system prompt). */
  private readonly maxTurns = 24;
  /** TTL del historial: 2 h sin actividad y la conversación se reinicia. */
  private readonly historyTtlSec = 2 * 60 * 60;
  /** TTL de la marca de idempotencia por MessageSid. */
  private readonly seenTtlSec = 10 * 60;

  constructor(@Inject(REDIS_CLIENT) private readonly redis: Redis) {}

  private histKey(convKey: string): string {
    return `wa:hist:${convKey}`;
  }

  /** Carga el historial (sin el system prompt, que se antepone en cada llamada). */
  async getHistory(convKey: string): Promise<ChatTurn[]> {
    try {
      const raw = await this.redis.get(this.histKey(convKey));
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as ChatTurn[]) : [];
    } catch (e) {
      this.logger.warn(`No se pudo leer historial ${convKey}: ${msg(e)}`);
      return [];
    }
  }

  /** Reemplaza el historial, recortándolo a los últimos `maxTurns` turnos. */
  async setHistory(convKey: string, turns: ChatTurn[]): Promise<void> {
    try {
      const trimmed = this.trim(turns);
      await this.redis.set(
        this.histKey(convKey),
        JSON.stringify(trimmed),
        'EX',
        this.historyTtlSec,
      );
    } catch (e) {
      this.logger.warn(`No se pudo guardar historial ${convKey}: ${msg(e)}`);
    }
  }

  /** Borra el hilo (p.ej. ante "reiniciar" o "olvida todo"). */
  async clear(convKey: string): Promise<void> {
    try {
      await this.redis.del(this.histKey(convKey));
    } catch {
      /* noop */
    }
  }

  /**
   * Idempotencia: devuelve true la PRIMERA vez que se ve un MessageSid y false
   * en reintentos de Twilio. Implementado con SET NX EX (atómico).
   */
  async markFirstSeen(messageSid: string): Promise<boolean> {
    try {
      const res = await this.redis.set(
        `wa:seen:${messageSid}`,
        '1',
        'EX',
        this.seenTtlSec,
        'NX',
      );
      return res === 'OK';
    } catch (e) {
      // Si Redis falla, preferimos procesar (no perder el mensaje) a deduplicar.
      this.logger.warn(`Idempotencia degradada para ${messageSid}: ${msg(e)}`);
      return true;
    }
  }

  /**
   * Recorta conservando los turnos más recientes, pero sin romper la cadena de
   * function-calling: nunca dejamos un mensaje `tool` huérfano al principio
   * (OpenAI exige que cada `tool` siga a un `assistant` con tool_calls).
   */
  private trim(turns: ChatTurn[]): ChatTurn[] {
    if (turns.length <= this.maxTurns) return turns;
    let start = turns.length - this.maxTurns;
    while (start < turns.length && turns[start].role === 'tool') start += 1;
    return turns.slice(start);
  }
}

function msg(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}
