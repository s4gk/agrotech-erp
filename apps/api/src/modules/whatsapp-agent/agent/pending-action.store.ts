import { Injectable } from '@nestjs/common';
import { UserRole } from '@agrotech/shared';
import { PreparedRun } from './tool.types';

/** Una escritura preparada y a la espera de confirmación del usuario. */
export interface PendingAction {
  /** Resumen legible que se mostró al usuario al preparar. */
  summary: string;
  /** Roles autorizados a ejecutarla (se re-valida al confirmar). */
  allowedRoles?: UserRole[];
  /** Momento de creación (epoch ms) para el TTL. */
  createdAt: number;
  /** Cierre que ejecuta la escritura real. */
  run: PreparedRun;
}

/**
 * Almacén en memoria de acciones pendientes de confirmación, una por
 * conversación. Es deliberadamente en memoria (no Redis) porque guarda un
 * cierre `run` no serializable; el TTL corto hace aceptable perderlas en un
 * reinicio. El backend corre en un solo proceso PM2 (fork), así que el Map es
 * coherente para todas las peticiones.
 */
@Injectable()
export class PendingActionStore {
  /** TTL de una acción pendiente: 10 min sin confirmar y caduca. */
  private readonly ttlMs = 10 * 60 * 1000;
  private readonly map = new Map<string, PendingAction>();

  set(convKey: string, action: Omit<PendingAction, 'createdAt'>): void {
    this.map.set(convKey, { ...action, createdAt: Date.now() });
  }

  has(convKey: string): boolean {
    const a = this.map.get(convKey);
    if (!a) return false;
    if (this.expired(a)) {
      this.map.delete(convKey);
      return false;
    }
    return true;
  }

  /** Devuelve y ELIMINA la acción pendiente (consumo único). Null si no hay o caducó. */
  take(convKey: string): PendingAction | null {
    const a = this.map.get(convKey);
    this.map.delete(convKey);
    if (!a) return null;
    if (this.expired(a)) return null;
    return a;
  }

  clear(convKey: string): void {
    this.map.delete(convKey);
  }

  private expired(a: PendingAction): boolean {
    return Date.now() - a.createdAt > this.ttlMs;
  }
}
