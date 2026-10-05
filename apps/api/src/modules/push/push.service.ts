import { BadRequestException, Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../prisma/prisma.service';
import {
  MensajePush,
  ProveedorApns,
  ProveedorFcm,
  ProveedorPush,
  cargarApns,
  cargarFcm,
} from './proveedores';

export type Plataforma = 'ios' | 'android';

/** Canales ya construidos. Inyectable para probar sin credenciales reales. */
export const PROVEEDORES_PUSH = 'PROVEEDORES_PUSH';
export type ProveedoresPush = Partial<Record<Plataforma, ProveedorPush>>;

export interface ResumenEnvio {
  enviados: number;
  /** Sin credenciales para su plataforma: quedó en el log. */
  omitidos: number;
  /** El servicio dijo que ya no existen: se borraron. */
  invalidos: number;
  fallidos: number;
}

/**
 * Registro de teléfonos y envío de notificaciones push.
 *
 * SIN CREDENCIALES NO FALLA: cada envío queda en el log y se cuenta como
 * omitido. Así se puede llamar desde cualquier módulo desde ya (alertas,
 * retiros ICA, tareas) y el día que lleguen las llaves de Firebase y Apple
 * basta con ponerlas en el .env (ver docs/APP_MOVIL.md → «Notificaciones push»).
 */
@Injectable()
export class PushService {
  private readonly log = new Logger(PushService.name);
  private readonly proveedores: ProveedoresPush;

  constructor(
    private readonly prisma: PrismaService,
    config: ConfigService,
    @Optional() @Inject(PROVEEDORES_PUSH) proveedores?: ProveedoresPush,
  ) {
    this.proveedores = proveedores ?? this.desdeEntorno(config);
  }

  private desdeEntorno(config: ConfigService): ProveedoresPush {
    const leer = (k: string) => config.get<string>(k);
    const out: ProveedoresPush = {};
    // Una credencial mal puesta no debe tumbar el arranque del API: se avisa
    // y esa plataforma queda en modo "solo log".
    try {
      const fcm = cargarFcm(leer);
      if (fcm) out.android = new ProveedorFcm(fcm);
    } catch (e) {
      this.log.error(`FCM mal configurado, Android queda sin push: ${(e as Error).message}`);
    }
    try {
      const apns = cargarApns(leer);
      if (apns) out.ios = new ProveedorApns(apns);
    } catch (e) {
      this.log.error(`APNs mal configurado, iOS queda sin push: ${(e as Error).message}`);
    }
    this.log.log(
      `Push: Android ${out.android ? 'FCM' : 'sin credenciales (solo log)'}, iOS ${out.ios ? 'APNs' : 'sin credenciales (solo log)'}`,
    );
    return out;
  }

  /**
   * Registra (o reasigna) el token de este teléfono al usuario actual. Si el
   * token ya estaba con otra persona —otro trabajador entró en el mismo
   * teléfono— pasa al nuevo: los avisos siguen a quien tiene el aparato.
   */
  async registrar(userId: string, organizationId: string, token: string, platform: Plataforma) {
    if (!organizationId) throw new BadRequestException('Primero hay que pertenecer a una organización');
    await this.prisma.deviceToken.upsert({
      where: { token },
      create: { userId, organizationId, token, platform },
      update: { userId, organizationId, platform },
    });
    return { ok: true as const };
  }

  /** Borra el token, solo si es del usuario que lo pide (al cerrar sesión). */
  async borrar(userId: string, token: string) {
    await this.prisma.deviceToken.deleteMany({ where: { token, userId } });
    return { ok: true as const };
  }

  async enviarAUsuarios(userIds: string[], msg: MensajePush): Promise<ResumenEnvio> {
    if (userIds.length === 0) return { enviados: 0, omitidos: 0, invalidos: 0, fallidos: 0 };
    const tokens = await this.prisma.deviceToken.findMany({ where: { userId: { in: userIds } } });
    return this.enviarATokens(tokens, msg);
  }

  async enviarAOrganizacion(organizationId: string, msg: MensajePush): Promise<ResumenEnvio> {
    const tokens = await this.prisma.deviceToken.findMany({ where: { organizationId } });
    return this.enviarATokens(tokens, msg);
  }

  /** Nunca lanza: una notificación que no sale no puede tumbar lo que la originó. */
  private async enviarATokens(
    tokens: { id: string; token: string; platform: string }[],
    msg: MensajePush,
  ): Promise<ResumenEnvio> {
    const r: ResumenEnvio = { enviados: 0, omitidos: 0, invalidos: 0, fallidos: 0 };
    for (const t of tokens) {
      const canal = this.proveedores[t.platform as Plataforma];
      if (!canal) {
        r.omitidos++;
        this.log.log(`[push sin credenciales] ${t.platform} …${t.token.slice(-6)}: «${msg.titulo}» — ${msg.cuerpo}`);
        continue;
      }
      const res = await canal.enviar(t.token, msg);
      if (res.ok) {
        r.enviados++;
      } else if (res.tokenInvalido) {
        r.invalidos++;
        await this.prisma.deviceToken.deleteMany({ where: { id: t.id } }).catch(() => undefined);
      } else {
        r.fallidos++;
        this.log.warn(`Push a ${t.platform} …${t.token.slice(-6)} falló: ${res.error ?? 'sin detalle'}`);
      }
    }
    return r;
  }
}
