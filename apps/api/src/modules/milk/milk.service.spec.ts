// Tests del guardado incremental del ordeño. Lo que se está protegiendo aquí es
// concreto: que el ordeñador pueda escribir los litros vaca por vaca durante 40
// minutos, corregirse, quedarse sin señal y recargar la página, sin que aparezca
// el mismo animal dos veces en la sesión ni se pierda lo apuntado.
import { Test } from '@nestjs/testing';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { MilkService } from './milk.service';
import { LactationService } from './lactation.service';
import { PrismaService } from '../../prisma/prisma.service';

type AnyFn = jest.Mock;

const ORG = 'org-1';
const SESION = 'ses-1';
const DIA = new Date('2026-08-29T00:00:00.000Z');

function buildPrisma() {
  const tx = {
    milkYieldRecord: { create: jest.fn() as AnyFn, update: jest.fn() as AnyFn },
    animalEvent: { create: jest.fn() as AnyFn },
  };
  tx.milkYieldRecord.create.mockResolvedValue({ id: 'rec-nuevo' });
  tx.milkYieldRecord.update.mockResolvedValue({ id: 'rec-viejo' });
  return {
    tx,
    milkingSession: { findFirst: jest.fn() as AnyFn },
    milkYieldRecord: { findMany: jest.fn().mockResolvedValue([]) as AnyFn },
    lactation: { findMany: jest.fn().mockResolvedValue([]) as AnyFn },
    animal: { count: jest.fn().mockResolvedValue(1) as AnyFn },
    $transaction: jest.fn((cb: (t: typeof tx) => unknown) => cb(tx)) as AnyFn,
  };
}

async function createService(prisma: ReturnType<typeof buildPrisma>) {
  const moduleRef = await Test.createTestingModule({
    providers: [
      MilkService,
      { provide: PrismaService, useValue: prisma },
      { provide: LactationService, useValue: { recomputeMetrics: jest.fn() } },
    ],
  }).compile();
  return moduleRef.get(MilkService);
}

function sesionAbierta() {
  return { id: SESION, organizationId: ORG, status: 'OPEN', sessionDate: DIA, shift: 'AM', milkerId: 'w1' };
}

describe('MilkService.patchRecords', () => {
  it('404 si la sesión no es de la organización', async () => {
    const prisma = buildPrisma();
    prisma.milkingSession.findFirst.mockResolvedValue(null);
    const service = await createService(prisma);

    await expect(
      service.patchRecords(ORG, SESION, { records: [{ animalId: 'a1', liters: 10 }] }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('no deja tocar una sesión ya cerrada', async () => {
    const prisma = buildPrisma();
    prisma.milkingSession.findFirst.mockResolvedValue({ ...sesionAbierta(), status: 'CLOSED' });
    const service = await createService(prisma);

    await expect(
      service.patchRecords(ORG, SESION, { records: [{ animalId: 'a1', liters: 10 }] }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rechaza el mismo animal repetido en un envío: no se sabría qué litros valen', async () => {
    const prisma = buildPrisma();
    prisma.milkingSession.findFirst.mockResolvedValue(sesionAbierta());
    const service = await createService(prisma);

    await expect(
      service.patchRecords(ORG, SESION, {
        records: [
          { animalId: 'a1', liters: 10 },
          { animalId: 'a1', liters: 12 },
        ],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rechaza litros de un animal de otra organización', async () => {
    const prisma = buildPrisma();
    prisma.milkingSession.findFirst.mockResolvedValue(sesionAbierta());
    prisma.animal.count.mockResolvedValue(0);
    const service = await createService(prisma);

    await expect(
      service.patchRecords(ORG, SESION, { records: [{ animalId: 'ajeno', liters: 10 }] }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('crea el renglón la primera vez que se escriben los litros de una vaca', async () => {
    const prisma = buildPrisma();
    prisma.milkingSession.findFirst.mockResolvedValue(sesionAbierta());
    const service = await createService(prisma);

    const res = await service.patchRecords(ORG, SESION, { records: [{ animalId: 'a1', liters: 12 }] });

    expect(res).toMatchObject({ created: 1, updated: 0, unchanged: 0 });
    expect(prisma.tx.milkYieldRecord.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ sessionId: SESION, animalId: 'a1', liters: 12 }) }),
    );
  });

  it('corrige el renglón existente en vez de duplicar la vaca en la sesión', async () => {
    const prisma = buildPrisma();
    prisma.milkingSession.findFirst.mockResolvedValue(sesionAbierta());
    prisma.milkYieldRecord.findMany.mockResolvedValue([
      { id: 'rec-viejo', animalId: 'a1', liters: 12, lactationId: null },
    ]);
    const service = await createService(prisma);

    const res = await service.patchRecords(ORG, SESION, { records: [{ animalId: 'a1', liters: 14 }] });

    expect(res).toMatchObject({ created: 0, updated: 1, unchanged: 0 });
    expect(prisma.tx.milkYieldRecord.create).not.toHaveBeenCalled();
    expect(prisma.tx.milkYieldRecord.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'rec-viejo' }, data: expect.objectContaining({ liters: 14 }) }),
    );
  });

  it('al corregir emite OTRO evento, con los litros que había antes', async () => {
    // El event store es append-only por trigger: corregir no puede borrar el
    // evento viejo, así que la corrección se cuenta como un evento nuevo que
    // dice de dónde venía.
    const prisma = buildPrisma();
    prisma.milkingSession.findFirst.mockResolvedValue(sesionAbierta());
    prisma.milkYieldRecord.findMany.mockResolvedValue([
      { id: 'rec-viejo', animalId: 'a1', liters: 12, lactationId: null },
    ]);
    const service = await createService(prisma);

    await service.patchRecords(ORG, SESION, { records: [{ animalId: 'a1', liters: 14 }] });

    expect(prisma.tx.animalEvent.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          eventType: 'MILK_YIELD',
          data: expect.objectContaining({ liters: 14, corrigeLitros: 12 }),
        }),
      }),
    );
  });

  it('reenviar los mismos litros no escribe nada: es el reintento tras un corte de red', async () => {
    const prisma = buildPrisma();
    prisma.milkingSession.findFirst.mockResolvedValue(sesionAbierta());
    prisma.milkYieldRecord.findMany.mockResolvedValue([
      { id: 'rec-viejo', animalId: 'a1', liters: 12, lactationId: null },
    ]);
    const service = await createService(prisma);

    const res = await service.patchRecords(ORG, SESION, { records: [{ animalId: 'a1', liters: 12 }] });

    expect(res).toMatchObject({ created: 0, updated: 0, unchanged: 1 });
    expect(prisma.tx.milkYieldRecord.update).not.toHaveBeenCalled();
    expect(prisma.tx.animalEvent.create).not.toHaveBeenCalled();
  });

  it('calcula los días en leche desde el parto de la lactancia activa', async () => {
    const prisma = buildPrisma();
    prisma.milkingSession.findFirst.mockResolvedValue(sesionAbierta());
    prisma.lactation.findMany.mockResolvedValue([
      { id: 'lac-1', animalId: 'a1', calvingDate: new Date('2026-08-19T00:00:00.000Z') },
    ]);
    const service = await createService(prisma);

    await service.patchRecords(ORG, SESION, { records: [{ animalId: 'a1', liters: 12 }] });

    expect(prisma.tx.milkYieldRecord.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ dim: 10, lactationId: 'lac-1' }) }),
    );
  });

  it('una vaca sin lactancia abierta se registra igual, sin días en leche', async () => {
    const prisma = buildPrisma();
    prisma.milkingSession.findFirst.mockResolvedValue(sesionAbierta());
    const service = await createService(prisma);

    await service.patchRecords(ORG, SESION, { records: [{ animalId: 'a1', liters: 8 }] });

    expect(prisma.tx.milkYieldRecord.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ dim: null, lactationId: null }) }),
    );
  });

  it('mezcla altas y correcciones en un solo envío', async () => {
    const prisma = buildPrisma();
    prisma.milkingSession.findFirst.mockResolvedValue(sesionAbierta());
    prisma.animal.count.mockResolvedValue(3);
    prisma.milkYieldRecord.findMany.mockResolvedValue([
      { id: 'r1', animalId: 'a1', liters: 12, lactationId: null },
      { id: 'r2', animalId: 'a2', liters: 9, lactationId: null },
    ]);
    const service = await createService(prisma);

    const res = await service.patchRecords(ORG, SESION, {
      records: [
        { animalId: 'a1', liters: 12 }, // igual
        { animalId: 'a2', liters: 11 }, // corrección
        { animalId: 'a3', liters: 7 }, // nueva
      ],
    });

    expect(res).toMatchObject({ created: 1, updated: 1, unchanged: 1 });
  });
});

// ─── Abrir turno sin señal ───────────────────────────────────────────────────
// El turno se abre en el teléfono con un id propio y los litros se encolan
// colgados de él. Al subir: el reintento devuelve el mismo turno, y si otro
// ordeñador ya abrió ese turno, se devuelve el suyo (la cola reescribe los litros).
describe('MilkService.openSession con id del cliente', () => {
  const ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  const dto = { id: ID, farmId: 'farm-1', sessionDate: '2026-10-05', shift: 'AM' } as any;

  function prismaTurno() {
    const prisma = buildPrisma() as any;
    prisma.farm = { findFirst: jest.fn().mockResolvedValue({ id: 'farm-1' }) };
    prisma.milkingSession.create = jest.fn(async ({ data }: any) => data);
    return prisma;
  }

  it('crea el turno con el id del teléfono', async () => {
    const prisma = prismaTurno();
    prisma.milkingSession.findFirst.mockResolvedValue(null);
    const service = await createService(prisma);
    const out: any = await service.openSession(ORG, dto);
    expect(out.id).toBe(ID);
  });

  it('reintento: si ese id ya subió, devuelve el mismo turno', async () => {
    const prisma = prismaTurno();
    prisma.milkingSession.findFirst.mockResolvedValueOnce({ id: ID, status: 'OPEN' });
    const service = await createService(prisma);
    const out: any = await service.openSession(ORG, dto);
    expect(out.id).toBe(ID);
    expect(prisma.milkingSession.create).not.toHaveBeenCalled();
  });

  it('turno ya abierto por otro: devuelve el existente en vez de error', async () => {
    const prisma = prismaTurno();
    prisma.milkingSession.findFirst
      .mockResolvedValueOnce(null) // no existe con ese id
      .mockResolvedValueOnce({ id: 'ses-del-otro', status: 'OPEN' }); // sí por finca/fecha/turno
    prisma.milkingSession.create.mockRejectedValue({ code: 'P2002' });
    const service = await createService(prisma);
    const out: any = await service.openSession(ORG, dto);
    expect(out.id).toBe('ses-del-otro');
  });

  it('desde escritorio (sin id) el turno duplicado sigue siendo un error', async () => {
    const prisma = prismaTurno();
    prisma.milkingSession.create.mockRejectedValue({ code: 'P2002' });
    const service = await createService(prisma);
    await expect(service.openSession(ORG, { ...dto, id: undefined })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});
