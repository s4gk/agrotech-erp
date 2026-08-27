import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type Redis from 'ioredis';
import type { BudgetCheck, BudgetProvider, CostReport } from '@s4gk/wa-agent';
import { REDIS_CLIENT } from '../../../config/redis.module';

/** Zona del negocio: el "día" del contador es el día en Colombia, no en UTC. */
const BOGOTA_OFFSET_MIN = -5 * 60;

/**
 * Tope de gasto del agente, contado en Redis.
 *
 * Es la defensa contra la factura sorpresa: un prompt en bucle, una herramienta
 * que devuelve un texto enorme o alguien mandando cien mensajes seguidos pueden
 * gastar en un día lo presupuestado para el mes, y nadie se entera hasta que
 * llega el cobro.
 *
 * El contador vive en Redis y no en memoria por dos razones: sobrevive a los
 * reinicios de PM2 (si no, cada deploy regala el tope de nuevo) y es correcto
 * con varias instancias.
 *
 * El día se corta a medianoche de COLOMBIA. Con `Date.UTC` el tope se
 * reiniciaría a las 7 PM hora local, justo a mitad de la jornada.
 */
@Injectable()
export class RedisBudgetProvider implements BudgetProvider {
  private readonly logger = new Logger(RedisBudgetProvider.name);

  /** Tope diario de la organización en USD. 0 = sin tope. */
  private readonly dailyUsd: number;
  /** Tope diario por usuario en USD. 0 = sin tope. */
  private readonly perUserUsd: number;

  constructor(
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
    config: ConfigService,
  ) {
    this.dailyUsd = Number(config.get('WHATSAPP_BOT_DAILY_USD') ?? 5);
    this.perUserUsd = Number(config.get('WHATSAPP_BOT_USER_DAILY_USD') ?? 1.5);
  }

  /** Clave del día en hora de Colombia (yyyy-mm-dd). */
  private today(): string {
    const now = new Date();
    const local = new Date(now.getTime() + (BOGOTA_OFFSET_MIN - now.getTimezoneOffset()) * 60_000);
    return local.toISOString().slice(0, 10);
  }

  private globalKey() { return `wa:v2:cost:${this.today()}`; }
  private userKey(userId: string) { return `wa:v2:cost:${this.today()}:${userId}`; }

  async allow(check: BudgetCheck): Promise<boolean | string> {
    if (this.dailyUsd <= 0 && this.perUserUsd <= 0) return true;
    try {
      const [globalRaw, userRaw] = await this.redis.mget(
        this.globalKey(),
        this.userKey(check.userId),
      );
      const spentGlobal = Number(globalRaw ?? 0);
      const spentUser = Number(userRaw ?? 0);

      if (this.dailyUsd > 0 && spentGlobal >= this.dailyUsd) {
        this.logger.warn(`Tope diario del bot alcanzado: ${spentGlobal.toFixed(2)} USD`);
        return 'El asistente alcanzó su límite de uso por hoy. Vuelve mañana o escríbele al administrador.';
      }
      if (this.perUserUsd > 0 && spentUser >= this.perUserUsd) {
        return 'Alcanzaste tu límite de consultas por hoy. Mañana se reinicia.';
      }
      return true;
    } catch (err) {
      // Si Redis falla, se deja pasar: quedarse sin bot por no poder leer el
      // contador es peor que gastar de más un rato. El fallo queda en el log.
      this.logger.error(`No se pudo leer el presupuesto: ${(err as Error).message}`);
      return true;
    }
  }

  async record(report: CostReport): Promise<void> {
    if (report.costUsd === null) return;
    try {
      // TTL de 48 h: cubre el día en curso con margen para husos y reinicios.
      const ttl = 48 * 60 * 60;
      const pipe = this.redis.multi();
      pipe.incrbyfloat(this.globalKey(), report.costUsd);
      pipe.expire(this.globalKey(), ttl);
      pipe.incrbyfloat(this.userKey(report.userId), report.costUsd);
      pipe.expire(this.userKey(report.userId), ttl);
      await pipe.exec();
    } catch (err) {
      this.logger.error(`No se pudo registrar el gasto: ${(err as Error).message}`);
    }
  }

  /** Gasto acumulado del día, para la vista de administración. */
  async spentToday(): Promise<{ totalUsd: number; capUsd: number }> {
    const raw = await this.redis.get(this.globalKey());
    return { totalUsd: Number(raw ?? 0), capUsd: this.dailyUsd };
  }
}
