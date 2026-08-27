// Regresiones de los dos fallos que destapó la verificación end-to-end del
// módulo RFID. Ambos eran silenciosos, que es lo que los hacía peligrosos:
// el sistema no fallaba, simplemente registraba el dato en el lugar equivocado
// o lo perdía.
import { Test } from '@nestjs/testing';
import { ConflictException } from '@nestjs/common';
import { RfidCaptureMethod, RfidReadOutcome } from '@agrotech/shared';
import { RfidAssignmentService } from './rfid-assignment.service';
import { RfidIngestService } from './rfid-ingest.service';
import { RfidResolverService } from './rfid-resolver.service';
import { PrismaService } from '../../../prisma/prisma.service';

type AnyFn = jest.Mock;

describe('RFID · una chapeta puesta en otro animal no se roba en silencio', () => {
  function build() {
    const prisma = {
      animal: { findFirst: jest.fn().mockResolvedValue({ id: 'animal-B' }) as AnyFn },
      rfidTag: { upsert: jest.fn().mockResolvedValue({ id: 'tag-1', epc: '170000000000001' }) as AnyFn },
      rfidAssignment: { findFirst: jest.fn() as AnyFn },
      $transaction: jest.fn(async (cb: (t: unknown) => unknown) => cb({
        rfidAssignment: { updateMany: jest.fn(), create: jest.fn().mockResolvedValue({ id: 'as-1' }) },
      })) as AnyFn,
    };
    const resolver = { invalidate: jest.fn() };
    const eventStore = { append: jest.fn() };
    return { prisma, resolver, eventStore };
  }

  async function service(deps: ReturnType<typeof build>) {
    const mod = await Test.createTestingModule({
      providers: [
        RfidAssignmentService,
        { provide: PrismaService, useValue: deps.prisma },
        { provide: RfidResolverService, useValue: deps.resolver },
        { provide: 'EventStoreService', useValue: deps.eventStore },
      ],
    })
      .overrideProvider(RfidResolverService).useValue(deps.resolver)
      .compile()
      .catch(async () => {
        // El token del event store se resuelve por clase; si el contenedor no lo
        // encuentra por nombre, se instancia el servicio a mano.
        return null;
      });
    if (mod) return mod.get(RfidAssignmentService);
    return new RfidAssignmentService(
      deps.prisma as never,
      deps.resolver as never,
      deps.eventStore as never,
    );
  }

  const input = {
    epc: '170000000000001',
    animalId: 'animal-B',
    tagType: 'EAR_ELECTRONIC' as never,
  };

  it('rechaza asignar un EPC que ya lleva otro animal, y dice cuál', async () => {
    const deps = build();
    deps.prisma.rfidAssignment.findFirst.mockResolvedValue({
      id: 'as-vieja',
      animalId: 'animal-A',
      animal: { id: 'animal-A', officialTag: 'CO-0042', privateTag: null, name: null },
    });
    const svc = await service(deps);

    await expect(svc.assign('org-1', input)).rejects.toBeInstanceOf(ConflictException);
    await expect(svc.assign('org-1', input)).rejects.toThrow(/CO-0042/);
    // Y sobre todo: no llegó a tocar la asignación.
    expect(deps.prisma.$transaction).not.toHaveBeenCalled();
  });

  it('permite el traslado cuando se pide explícitamente', async () => {
    const deps = build();
    deps.prisma.rfidAssignment.findFirst.mockResolvedValue({
      id: 'as-vieja',
      animalId: 'animal-A',
      animal: { id: 'animal-A', officialTag: 'CO-0042', privateTag: null, name: null },
    });
    const svc = await service(deps);

    await expect(svc.assign('org-1', { ...input, reassign: true })).resolves.toBeDefined();
    expect(deps.prisma.$transaction).toHaveBeenCalled();
  });

  it('no estorba cuando la chapeta ya es del MISMO animal', async () => {
    const deps = build();
    deps.prisma.rfidAssignment.findFirst.mockResolvedValue({
      id: 'as-vieja',
      animalId: 'animal-B',
      animal: { id: 'animal-B', officialTag: 'CO-0099', privateTag: null, name: null },
    });
    const svc = await service(deps);

    await expect(svc.assign('org-1', input)).resolves.toBeDefined();
  });

  it('no estorba cuando la chapeta está libre', async () => {
    const deps = build();
    deps.prisma.rfidAssignment.findFirst.mockResolvedValue(null);
    const svc = await service(deps);

    await expect(svc.assign('org-1', input)).resolves.toBeDefined();
  });
});

describe('RFID · el antirrebote no puede tragarse un pesaje', () => {
  /**
   * Se ejercita el SERVICIO REAL con sus dependencias simuladas. Probar una
   * copia de la condición no habría servido de nada: el fallo original no
   * estaba en la lógica del rebote sino en DÓNDE se aplicaba —antes de mirar
   * si la lectura traía peso—, y eso solo se ve ejecutando el camino entero.
   */
  function build(debounced: boolean) {
    const resolver = {
      isDebounced: jest.fn().mockResolvedValue(debounced),
      resolve: jest.fn().mockResolvedValue({
        known: true, assigned: true, animalId: 'animal-A', tagId: 'tag-1',
      }),
      invalidate: jest.fn(),
    };
    const prisma = {
      rfidReader: { findFirst: jest.fn().mockResolvedValue({ id: 'r1', debounceSeconds: 5, locationId: 'loc-1' }) },
      rfidReadEvent: { create: jest.fn().mockResolvedValue({ id: 'ev-1' }) },
      rfidTag: { update: jest.fn(), upsert: jest.fn() },
      animal: { update: jest.fn(), findFirst: jest.fn() },
    };
    const weights = { registerWeight: jest.fn().mockResolvedValue({ id: 'w-1' }) };
    const alerts = { raise: jest.fn(), open: jest.fn() };
    const eventStore = { append: jest.fn() };
    const svc = new RfidIngestService(
      prisma as never, resolver as never, alerts as never,
      eventStore as never, weights as never,
    );
    return { svc, resolver, weights, prisma };
  }

  const lectura = (weightKg?: number) => ({
    epc: '170000000000001',
    readerId: 'r1',
    source: RfidCaptureMethod.FIXED,
    operation: 'WEIGHING' as never,
    ...(weightKg === undefined ? {} : { weightKg }),
  });

  it('descarta por rebote una lectura repetida SIN peso', async () => {
    const { svc, weights } = build(true);
    const r = await svc.ingest('org-1', lectura());
    expect(r.outcome).toBe(RfidReadOutcome.DUPLICATE);
    expect(r.sideEffects).toContain('debounce');
    expect(weights.registerWeight).not.toHaveBeenCalled();
  });

  it('NO descarta una lectura que trae peso, aunque caiga en la ventana', async () => {
    // El caso real de la manga: el lector detecta al animal al entrar y la
    // báscula estabiliza y manda el peso dos segundos después. Antes se perdía
    // en silencio, que es justo el gesto que este módulo promete.
    const { svc, weights, resolver } = build(true);
    const r = await svc.ingest('org-1', lectura(412));
    expect(r.outcome).toBe(RfidReadOutcome.RESOLVED);
    expect(r.sideEffects).toContain('weight:registered');
    expect(weights.registerWeight).toHaveBeenCalled();
    // Ni siquiera se consulta la ventana cuando hay dato nuevo que guardar.
    expect(resolver.isDebounced).not.toHaveBeenCalled();
  });

  it('un peso de cero también es un dato y no se descarta', async () => {
    // Con `!input.weightKg` el cero se habría tratado como ausente y el pesaje
    // se habría vuelto a perder.
    const { svc, resolver } = build(true);
    const r = await svc.ingest('org-1', lectura(0));
    expect(r.outcome).toBe(RfidReadOutcome.RESOLVED);
    expect(resolver.isDebounced).not.toHaveBeenCalled();
  });

  it('sigue rebotando lecturas repetidas de paso por potrero', async () => {
    const { svc } = build(true);
    const r = await svc.ingest('org-1', {
      epc: '170000000000001',
      readerId: 'r1',
      source: RfidCaptureMethod.FIXED,
      operation: 'PADDOCK_IO' as never,
    });
    expect(r.outcome).toBe(RfidReadOutcome.DUPLICATE);
  });
});
