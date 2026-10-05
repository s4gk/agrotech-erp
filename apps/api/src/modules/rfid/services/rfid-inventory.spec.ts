// Conteo de inventario con el lector RFID. Lo que se protege: que el conteo
// hecho sin señal en el potrero suba UNA vez aunque la cola lo reintente, que
// no se cuele un id de otra organización y que un animal dado de baja entre
// tanto no deje el conteo atascado.
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { RfidInventoryService } from './rfid-inventory.service';
import type { CreateInventoryCountDto } from '../dto/inventory-count.dto';

const ORG = 'org-1';
const FINCA = '11111111-1111-4111-8111-111111111111';
const POTRERO = '22222222-2222-4222-8222-222222222222';
const CONTEO = '33333333-3333-4333-8333-333333333333';
const A1 = 'aaaaaaaa-0000-4000-8000-000000000001';
const A2 = 'aaaaaaaa-0000-4000-8000-000000000002';
const A3 = 'aaaaaaaa-0000-4000-8000-000000000003';
const AJENO = 'bbbbbbbb-0000-4000-8000-000000000009';

function build() {
  const prisma = {
    rfidInventoryCount: {
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: data.id ?? 'nuevo', ...data })),
      findMany: jest.fn().mockResolvedValue([]),
    },
    farm: { findFirst: jest.fn().mockResolvedValue({ id: FINCA }) },
    paddock: { findFirst: jest.fn().mockResolvedValue({ id: POTRERO }) },
    animalBatch: { findFirst: jest.fn().mockResolvedValue({ id: 'lote' }) },
    animal: {
      findMany: jest.fn().mockImplementation(({ where }) =>
        Promise.resolve((where.id.in as string[]).filter((id) => id !== AJENO).map((id) => ({ id }))),
      ),
    },
  };
  const service = new RfidInventoryService(prisma as any);
  return { prisma, service };
}

const dto = (extra: Partial<CreateInventoryCountDto> = {}): CreateInventoryCountDto => ({
  id: CONTEO,
  farmId: FINCA,
  paddockId: POTRERO,
  expectedCount: 3,
  presentAnimalIds: [A1, A2],
  missingAnimalIds: [A3],
  extraAnimalIds: [],
  unknownEpcs: ['170000000000999'],
  startedAt: '2026-10-06T10:00:00.000Z',
  finishedAt: '2026-10-06T10:20:00.000Z',
  ...extra,
});

describe('RfidInventoryService.create', () => {
  it('guarda el conteo con el id del teléfono y quién lo hizo', async () => {
    const { prisma, service } = build();
    const out: any = await service.create(ORG, dto(), 'user-1');
    expect(out.id).toBe(CONTEO);
    const data = prisma.rfidInventoryCount.create.mock.calls[0][0].data;
    expect(data).toMatchObject({
      id: CONTEO,
      organizationId: ORG,
      farmId: FINCA,
      paddockId: POTRERO,
      batchId: null,
      expectedCount: 3,
      presentAnimalIds: [A1, A2],
      missingAnimalIds: [A3],
      countedById: 'user-1',
    });
  });

  it('un reintento con el mismo id devuelve el guardado y no crea otro', async () => {
    const { prisma, service } = build();
    prisma.rfidInventoryCount.findFirst.mockResolvedValue({ id: CONTEO, organizationId: ORG });
    const out: any = await service.create(ORG, dto());
    expect(out.id).toBe(CONTEO);
    expect(prisma.rfidInventoryCount.create).not.toHaveBeenCalled();
    // El id se busca DENTRO de la organización: el de otra no se devuelve.
    expect(prisma.rfidInventoryCount.findFirst.mock.calls[0][0].where).toEqual({ id: CONTEO, organizationId: ORG });
  });

  it('dos copias simultáneas: la que choca (P2002) devuelve la primera', async () => {
    const { prisma, service } = build();
    prisma.rfidInventoryCount.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: CONTEO, organizationId: ORG });
    prisma.rfidInventoryCount.create.mockRejectedValue({ code: 'P2002' });
    const out: any = await service.create(ORG, dto());
    expect(out.id).toBe(CONTEO);
  });

  it('sin id del cliente, el choque es un error de verdad', async () => {
    const { prisma, service } = build();
    prisma.rfidInventoryCount.create.mockRejectedValue({ code: 'P2002' });
    await expect(service.create(ORG, dto({ id: undefined }))).rejects.toEqual({ code: 'P2002' });
  });

  it('descarta ids de otra organización y repetidos, sin rechazar el conteo', async () => {
    const { prisma, service } = build();
    await service.create(
      ORG,
      dto({ presentAnimalIds: [A1, A1, AJENO], extraAnimalIds: [AJENO], unknownEpcs: ['1', '1', '2'] }),
    );
    const data = prisma.rfidInventoryCount.create.mock.calls[0][0].data;
    expect(data.presentAnimalIds).toEqual([A1]);
    expect(data.extraAnimalIds).toEqual([]);
    expect(data.unknownEpcs).toEqual(['1', '2']);
    expect(prisma.animal.findMany.mock.calls[0][0].where.organizationId).toBe(ORG);
  });

  it('exige potrero O lote, no los dos ni ninguno', async () => {
    const { service } = build();
    await expect(service.create(ORG, dto({ paddockId: undefined }))).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.create(ORG, dto({ batchId: 'lote' }))).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rechaza un conteo que termina antes de empezar', async () => {
    const { service } = build();
    await expect(
      service.create(ORG, dto({ finishedAt: '2026-10-06T09:00:00.000Z' })),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('la finca y el potrero tienen que ser de la organización', async () => {
    const { prisma, service } = build();
    prisma.farm.findFirst.mockResolvedValueOnce(null);
    await expect(service.create(ORG, dto())).rejects.toBeInstanceOf(NotFoundException);
    prisma.paddock.findFirst.mockResolvedValueOnce(null);
    await expect(service.create(ORG, dto())).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.paddock.findFirst.mock.calls[0][0].where).toEqual({
      id: POTRERO,
      organizationId: ORG,
      farmId: FINCA,
    });
  });

  it('cuenta un lote de la misma finca', async () => {
    const { prisma, service } = build();
    await service.create(ORG, dto({ paddockId: undefined, batchId: 'lote' }));
    expect(prisma.animalBatch.findFirst.mock.calls[0][0].where).toEqual({
      id: 'lote',
      organizationId: ORG,
      farmId: FINCA,
    });
    expect(prisma.rfidInventoryCount.create.mock.calls[0][0].data).toMatchObject({ batchId: 'lote', paddockId: null });
  });
});

describe('RfidInventoryService.list', () => {
  it('lista los de la finca dentro de la organización, con tope', async () => {
    const { prisma, service } = build();
    await service.list(ORG, FINCA, 1000);
    const args = prisma.rfidInventoryCount.findMany.mock.calls[0][0];
    expect(args.where).toEqual({ organizationId: ORG, farmId: FINCA });
    expect(args.take).toBe(100);
  });
});
