// Tests del puente entre las herramientas del ERP y el motor @s4gk/wa-agent.
// Lo que se prueba es el mecanismo de confirmación en dos fases: es donde una
// equivocación ejecuta una escritura que nadie confirmó, o pierde una que sí.
import { UserRole } from '@agrotech/shared';
import { PERMISSION_DENIED as ENGINE_DENIED } from '@s4gk/wa-agent';
import type { ToolContext as EngineCtx } from '@s4gk/wa-agent';
import { LegacyToolsetAdapter } from './legacy-toolset.adapter';
import {
  PERMISSION_DENIED as LEGACY_DENIED,
  type ToolDef as LegacyToolDef,
} from '../agent/tool.types';
import type { ResolvedIdentity } from '../dto/agent-intent';
import type { BotResolvers } from '../agent/bot-resolvers';

const identity: ResolvedIdentity = {
  organizationId: 'org-1',
  actorId: 'actor-1',
  actorType: 'USER',
  displayName: 'Tester',
  phone: '+573000000000',
  farmId: null,
  role: UserRole.OWNER,
};

const resolvers = {
  resolveAnimal: jest.fn(),
  resolveFarmId: jest.fn(),
  resolveCounterparty: jest.fn(),
  resolveSupply: jest.fn(),
} as unknown as BotResolvers;

function makeEngineCtx(over: Partial<EngineCtx> = {}) {
  const prepared: Array<Record<string, unknown>> = [];
  const audited: Array<Record<string, unknown>> = [];
  const ctx = {
    user: { id: identity.actorId, name: identity.displayName, permissions: ['*'] },
    convKey: 'twilio:573000000000',
    committing: false,
    can: () => true,
    canStrict: () => true,
    preparePending: (action: Record<string, unknown>) => {
      prepared.push(action);
      return `PREPARADO: ${action.summary}`;
    },
    sendDocument: async () => true,
    audit: async (entry: Record<string, unknown>) => {
      audited.push(entry);
    },
    ...over,
  } as unknown as EngineCtx;
  return { ctx, prepared, audited };
}

/** Herramienta de escritura al estilo viejo: prepara con un closure. */
function writeTool(run: jest.Mock, roles?: UserRole[]): LegacyToolDef {
  return {
    name: 'registrar_cosa',
    description: 'x',
    roles,
    parameters: { type: 'object', properties: {} },
    handler: async (args, ctx) =>
      ctx.prepare(`Registrar ${String(args.valor)}`, roles, run),
  };
}

const readTool: LegacyToolDef = {
  name: 'consultar_cosa',
  description: 'x',
  parameters: { type: 'object', properties: {} },
  handler: async () => 'resultado de lectura',
};

function build(tools: LegacyToolDef[], domain = 'finance') {
  return new LegacyToolsetAdapter([{ domain, tools }], resolvers, () => identity);
}

describe('LegacyToolsetAdapter', () => {
  beforeEach(() => jest.clearAllMocks());

  describe('confirmación en dos fases', () => {
    it('NO ejecuta la escritura al preparar; guarda los argumentos originales', async () => {
      const run = jest.fn().mockResolvedValue('ejecutado');
      const adapter = build([writeTool(run)]);
      const { ctx, prepared } = makeEngineCtx();

      const out = await adapter.execute('registrar_cosa', { valor: 42 }, ctx);

      expect(run).not.toHaveBeenCalled();
      expect(out).toContain('PREPARADO');
      expect(prepared).toHaveLength(1);
      // Lo que se guarda es serializable: los argumentos, no el closure.
      expect(prepared[0].commitInput).toEqual({ __args: { valor: 42 } });
      expect(prepared[0].permission).toBe('finance.write');
      expect(JSON.stringify(prepared[0])).toContain('42');
    });

    it('ejecuta la escritura al re-despachar en modo commit', async () => {
      const run = jest.fn().mockResolvedValue('✅ hecho');
      const adapter = build([writeTool(run)]);
      const { ctx, audited } = makeEngineCtx({ committing: true });

      const out = await adapter.execute(
        'registrar_cosa',
        { __args: { valor: 42 } },
        ctx,
      );

      expect(run).toHaveBeenCalledTimes(1);
      expect(run).toHaveBeenCalledWith(identity);
      expect(out).toBe('✅ hecho');
      // Toda escritura confirmada deja rastro.
      expect(audited).toHaveLength(1);
      expect(audited[0].action).toBe('whatsapp.registrar_cosa');
      expect((audited[0].detail as Record<string, unknown>).organizationId).toBe('org-1');
    });

    it('recupera los argumentos originales, no el sobre del commitInput', async () => {
      const run = jest.fn().mockResolvedValue('ok');
      const capturado: Record<string, unknown>[] = [];
      const tool: LegacyToolDef = {
        name: 'registrar_cosa',
        description: 'x',
        parameters: { type: 'object', properties: {} },
        handler: async (args, ctx) => {
          capturado.push(args);
          return ctx.prepare('resumen', undefined, run);
        },
      };
      const adapter = build([tool]);
      const { ctx } = makeEngineCtx({ committing: true });

      await adapter.execute('registrar_cosa', { __args: { monto: 500, nota: 'x' } }, ctx);
      expect(capturado[0]).toEqual({ monto: 500, nota: 'x' });
    });

    it('una lectura nunca prepara nada', async () => {
      const adapter = build([readTool]);
      const { ctx, prepared } = makeEngineCtx();

      const out = await adapter.execute('consultar_cosa', {}, ctx);
      expect(out).toBe('resultado de lectura');
      expect(prepared).toHaveLength(0);
    });
  });

  describe('permisos', () => {
    it('niega si el rol no está en la lista de la herramienta', async () => {
      const run = jest.fn();
      const adapter = build([writeTool(run, [UserRole.ACCOUNTANT])]);
      const worker = { ...identity, role: UserRole.WORKER };
      const a = new LegacyToolsetAdapter(
        [{ domain: 'finance', tools: [writeTool(run, [UserRole.ACCOUNTANT])] }],
        resolvers,
        () => worker,
      );
      const { ctx } = makeEngineCtx();

      expect(await a.execute('registrar_cosa', {}, ctx)).toBe(ENGINE_DENIED);
      expect(run).not.toHaveBeenCalled();
      expect(adapter).toBeDefined();
    });

    it('niega si el motor no concede el permiso del dominio', async () => {
      const run = jest.fn();
      const adapter = build([writeTool(run)]);
      const { ctx } = makeEngineCtx({ can: () => false });

      expect(await adapter.execute('registrar_cosa', {}, ctx)).toBe(ENGINE_DENIED);
      expect(run).not.toHaveBeenCalled();
    });

    it('RE-VALIDA el permiso al confirmar, no solo al preparar', async () => {
      const run = jest.fn();
      const adapter = build([writeTool(run)]);
      // El usuario perdió el permiso entre la preparación y el "sí".
      const { ctx } = makeEngineCtx({ committing: true, can: () => false });

      expect(await adapter.execute('registrar_cosa', { __args: {} }, ctx)).toBe(
        ENGINE_DENIED,
      );
      expect(run).not.toHaveBeenCalled();
    });

    it('traduce la denegación del estilo viejo a la del motor', async () => {
      const tool: LegacyToolDef = {
        name: 'consultar_cosa',
        description: 'x',
        parameters: { type: 'object', properties: {} },
        handler: async () => LEGACY_DENIED,
      };
      const adapter = build([tool]);
      const { ctx } = makeEngineCtx();
      expect(await adapter.execute('consultar_cosa', {}, ctx)).toBe(ENGINE_DENIED);
    });
  });

  describe('catálogo expuesto al modelo', () => {
    it('solo ofrece las herramientas que el usuario puede usar', () => {
      const soloContador = writeTool(jest.fn(), [UserRole.ACCOUNTANT]);
      const worker = { ...identity, role: UserRole.WORKER };
      const adapter = new LegacyToolsetAdapter(
        [{ domain: 'finance', tools: [soloContador, readTool] }],
        resolvers,
        () => worker,
      );
      const { ctx } = makeEngineCtx();

      const names = adapter.definitions(ctx).map((d) => d.name);
      expect(names).toEqual(['consultar_cosa']);
    });

    it('rechaza nombres duplicados al construirse', () => {
      expect(() =>
        new LegacyToolsetAdapter(
          [
            { domain: 'a', tools: [readTool] },
            { domain: 'b', tools: [readTool] },
          ],
          resolvers,
          () => identity,
        ),
      ).toThrow(/duplicada/i);
    });
  });

  describe('errores', () => {
    it('no propaga la excepción de una herramienta: responde en lenguaje llano', async () => {
      const tool: LegacyToolDef = {
        name: 'consultar_cosa',
        description: 'x',
        parameters: { type: 'object', properties: {} },
        handler: async () => {
          throw new Error('la base explotó');
        },
      };
      const adapter = build([tool]);
      const { ctx } = makeEngineCtx();

      const out = await adapter.execute('consultar_cosa', {}, ctx);
      expect(out).toContain('No pude completar');
      expect(out).not.toContain('explotó');
    });

    it('responde a una herramienta inexistente sin romperse', async () => {
      const adapter = build([readTool]);
      const { ctx } = makeEngineCtx();
      expect(await adapter.execute('no_existe', {}, ctx)).toContain('desconocida');
    });
  });

  describe('sondeo del catálogo sin conversación', () => {
    // Regresión: el motor pide `definitions()` al ARRANCAR, con un contexto sin
    // conversación. El adaptador lanzaba al no hallar identidad y eso tumbaba el
    // arranque de toda la API, que entraba en bucle de reinicio.
    it('lista el catálogo sin identidad, sin lanzar', () => {
      const adapter = new LegacyToolsetAdapter(
        [{ domain: 'finance', tools: [readTool, writeTool(jest.fn())] }],
        resolvers,
        () => null,
      );
      const { ctx } = makeEngineCtx();

      expect(() => adapter.definitions(ctx)).not.toThrow();
      expect(adapter.definitions(ctx).map((d) => d.name)).toEqual([
        'consultar_cosa',
        'registrar_cosa',
      ]);
    });

    it('sigue respetando el permiso del motor aunque no haya identidad', () => {
      const adapter = new LegacyToolsetAdapter(
        [{ domain: 'finance', tools: [readTool] }],
        resolvers,
        () => null,
      );
      const { ctx } = makeEngineCtx({ can: () => false });
      expect(adapter.definitions(ctx)).toEqual([]);
    });

    it('se NIEGA a ejecutar sin identidad: no se adivina el tenant', async () => {
      const run = jest.fn();
      const adapter = new LegacyToolsetAdapter(
        [{ domain: 'finance', tools: [writeTool(run)] }],
        resolvers,
        () => null,
      );
      const { ctx, prepared } = makeEngineCtx();

      const out = await adapter.execute('registrar_cosa', { valor: 1 }, ctx);
      expect(out).toContain('No pude identificarte');
      expect(run).not.toHaveBeenCalled();
      expect(prepared).toHaveLength(0);
    });
  });
});
