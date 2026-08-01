import { Injectable } from '@nestjs/common';
import { NotificationsService } from '../../../notifications/notifications.service';
import { ToolDef, ToolGroup } from '../tool.types';
import { capList } from './_util';

/** Herramientas de alertas y notificaciones de la plataforma. */
@Injectable()
export class NotificationsToolGroup implements ToolGroup {
  constructor(private readonly notifications: NotificationsService) {}

  tools(): ToolDef[] {
    return [
      {
        name: 'alertas_pendientes',
        description:
          'Lista las alertas/notificaciones sin leer de la organización (retiros, ' +
          'diagnósticos de preñez vencidos, sobrepastoreo, calidad de leche, etc.).',
        parameters: { type: 'object', properties: {} },
        handler: async (_args, ctx) => {
          const res: any = await this.notifications.list(ctx.identity.organizationId, {
            unreadOnly: true,
            limit: 20,
          });
          const data = res?.data ?? [];
          if (!data.length) return '✅ No tienes alertas pendientes.';
          const lines = data.map((n: any) => {
            const sev = n.severity === 'CRITICAL' ? '🔴' : n.severity === 'WARNING' ? '🟠' : 'ℹ️';
            return `${sev} ${n.title}${n.message ? ` — ${n.message}` : ''}`;
          });
          return `🔔 ${data.length} alerta(s) sin leer:\n${capList(lines, 15)}`;
        },
      },
      {
        name: 'marcar_alertas_leidas',
        description: 'Marca todas las alertas/notificaciones de la organización como leídas.',
        parameters: { type: 'object', properties: {} },
        handler: async (_args, ctx) => {
          const r: any = await this.notifications.markAllRead(ctx.identity.organizationId);
          return `✅ ${r?.updated ?? 0} alerta(s) marcada(s) como leídas.`;
        },
      },
    ];
  }
}
