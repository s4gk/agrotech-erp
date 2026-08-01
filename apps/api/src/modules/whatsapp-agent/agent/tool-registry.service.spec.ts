import { UserRole } from '@agrotech/shared';
import { ResolvedIdentity } from '../dto/agent-intent';
import { BotResolvers } from './bot-resolvers';
import { PendingActionStore } from './pending-action.store';
import { ToolRegistry } from './tool-registry.service';
import { ToolDef, ToolGroup } from './tool.types';

/**
 * Tests del registro de herramientas: catálogo, RBAC por rol y el protocolo de
 * confirmación de dos pasos (prepare → confirmar/cancelar). No tocan DB, Redis
 * ni el LLM: sólo la lógica de despacho y autorización.
 */
describe('ToolRegistry', () => {
  function identity(role: UserRole): ResolvedIdentity {
    return {
      organizationId: 'org-1',
      actorId: 'actor-1',
      actorType: 'USER',
      displayName: 'Tester',
      phone: '+573000000000',
      farmId: null,
      role,
    };
  }

  // Grupo de prueba: una lectura sólo-OWNER y una escritura que usa prepare().
  const group: ToolGroup = {
    tools(): ToolDef[] {
      return [
        {
          name: 'eco',
          description: 'devuelve ok',
          roles: [UserRole.OWNER],
          parameters: { type: 'object', properties: {} },
          handler: async () => 'ok',
        },
        {
          name: 'crear_cosa',
          description: 'prepara una escritura',
          roles: [UserRole.OWNER, UserRole.FOREMAN],
          parameters: { type: 'object', properties: {} },
          handler: async (_args, ctx) =>
            ctx.prepare('Crear la cosa X', [UserRole.OWNER, UserRole.FOREMAN], async () => 'cosa creada'),
        },
      ];
    },
  };

  function build(): ToolRegistry {
    return new ToolRegistry([group], new PendingActionStore(), {} as BotResolvers);
  }

  it('expone el catálogo en formato OpenAI incluyendo confirmar/cancelar', () => {
    const names = build()
      .openaiTools()
      .map((t) => t.function.name);
    expect(names).toEqual(expect.arrayContaining(['eco', 'crear_cosa', 'confirmar_accion', 'cancelar_accion']));
  });

  it('aplica RBAC: deniega a un rol no autorizado', async () => {
    const out = await build().execute('eco', {}, identity(UserRole.WORKER), 'k1');
    expect(out).toContain('PERMISO_DENEGADO');
  });

  it('permite a un rol autorizado', async () => {
    const out = await build().execute('eco', {}, identity(UserRole.OWNER), 'k1');
    expect(out).toBe('ok');
  });

  it('flujo de confirmación: prepara y luego ejecuta con confirmar_accion', async () => {
    const reg = build();
    const key = 'conv-confirm';
    const prepared = await reg.execute('crear_cosa', {}, identity(UserRole.OWNER), key);
    expect(prepared).toContain('PREPARADO');

    const done = await reg.execute('confirmar_accion', {}, identity(UserRole.OWNER), key);
    expect(done).toBe('cosa creada');

    // Segundo confirmar: ya no hay nada pendiente.
    const again = await reg.execute('confirmar_accion', {}, identity(UserRole.OWNER), key);
    expect(again).toContain('No hay ninguna acción pendiente');
  });

  it('cancelar_accion descarta la escritura preparada', async () => {
    const reg = build();
    const key = 'conv-cancel';
    await reg.execute('crear_cosa', {}, identity(UserRole.FOREMAN), key);
    const cancelled = await reg.execute('cancelar_accion', {}, identity(UserRole.FOREMAN), key);
    expect(cancelled).toContain('cancelada');

    const confirmAfter = await reg.execute('confirmar_accion', {}, identity(UserRole.FOREMAN), key);
    expect(confirmAfter).toContain('No hay ninguna acción pendiente');
  });

  it('re-valida RBAC al confirmar: otro rol no puede ejecutar lo preparado', async () => {
    const reg = build();
    const key = 'conv-rbac';
    await reg.execute('crear_cosa', {}, identity(UserRole.OWNER), key);
    const denied = await reg.execute('confirmar_accion', {}, identity(UserRole.READ_ONLY), key);
    expect(denied).toContain('PERMISO_DENEGADO');
  });
});
