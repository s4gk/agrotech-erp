// El conteo de cabezas por potrero dejó de ser un número escrito a mano al
// empezar el pastoreo y pasó a contarse de los animales que apuntan al potrero.
// Estos tests fijan que el dato viejo sigue visible (headCountDeclarado) pero ya
// no manda.
import { Test } from '@nestjs/testing';
import { PaddocksService } from './paddocks.service';
import { PrismaService } from '../../prisma/prisma.service';

type AnyFn = jest.Mock;

const ORG = 'org-1';
const FARM = 'farm-1';

function buildPrisma() {
  return {
    paddock: {
      findMany: jest.fn() as AnyFn,
      count: jest.fn().mockResolvedValue(0) as AnyFn,
      findFirst: jest.fn() as AnyFn,
      update: jest.fn() as AnyFn,
    },
    animal: { findMany: jest.fn().mockResolvedValue([]) as AnyFn },
    paddockOccupation: { findFirst: jest.fn() as AnyFn, create: jest.fn() as AnyFn, update: jest.fn() as AnyFn },
    // $transaction en forma de array: devuelve el resultado de cada promesa.
    $transaction: jest.fn((ops: Promise<unknown>[]) => Promise.all(ops)) as AnyFn,
  };
}

async function createService(prisma: ReturnType<typeof buildPrisma>) {
  const moduleRef = await Test.createTestingModule({
    providers: [PaddocksService, { provide: PrismaService, useValue: prisma }],
  }).compile();
  return moduleRef.get(PaddocksService);
}

function potrero(over: Record<string, unknown> = {}) {
  return {
    id: 'p1',
    name: 'La Loma',
    status: 'OCCUPIED',
    hectares: 10,
    occupations: [{ headCount: 40, startDate: new Date(), plannedDays: 30 }],
    _count: { animals: 37 },
    ...over,
  };
}

describe('PaddocksService — cabezas reales', () => {
  it('el listado cuenta los animales de verdad y conserva el número declarado', async () => {
    const prisma = buildPrisma();
    prisma.paddock.findMany.mockResolvedValue([potrero()]);
    prisma.paddock.count.mockResolvedValue(1);
    const service = await createService(prisma);

    const { data } = await service.list(FARM, ORG);

    expect(data[0]).toMatchObject({ headCount: 37, headCountDeclarado: 40 });
    // El _count crudo de Prisma no se filtra al cliente.
    expect(data[0]).not.toHaveProperty('_count');
  });

  it('solo cuenta animales activos: los dados de baja no ocupan potrero', async () => {
    const prisma = buildPrisma();
    prisma.paddock.findMany.mockResolvedValue([potrero()]);
    prisma.paddock.count.mockResolvedValue(1);
    const service = await createService(prisma);

    await service.list(FARM, ORG);

    expect(prisma.paddock.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        include: expect.objectContaining({
          _count: { select: { animals: { where: { isActive: true } } } },
        }),
      }),
    );
  });

  it('un potrero sin ocupación abierta no tiene número declarado, pero sí cabezas', async () => {
    const prisma = buildPrisma();
    prisma.paddock.findMany.mockResolvedValue([potrero({ occupations: [], _count: { animals: 5 } })]);
    prisma.paddock.count.mockResolvedValue(1);
    const service = await createService(prisma);

    const { data } = await service.list(FARM, ORG);

    expect(data[0]).toMatchObject({ headCount: 5, headCountDeclarado: null });
  });

  it('el resumen de la finca suma cabezas y calcula la carga animal', async () => {
    const prisma = buildPrisma();
    prisma.paddock.findMany.mockResolvedValue([
      potrero({ id: 'p1', hectares: 10, _count: { animals: 20 }, occupations: [] }),
      potrero({ id: 'p2', hectares: 30, _count: { animals: 20 }, occupations: [] }),
    ]);
    prisma.paddock.count.mockResolvedValue(2);
    const service = await createService(prisma);

    const { totals } = await service.farmSummary(FARM, ORG);

    expect(totals).toMatchObject({ heads: 40, hectares: 40, headsPerHectare: 1 });
  });

  it('sin hectáreas registradas la carga animal es null, no una división por cero', async () => {
    const prisma = buildPrisma();
    prisma.paddock.findMany.mockResolvedValue([
      potrero({ hectares: null, _count: { animals: 12 }, occupations: [] }),
    ]);
    prisma.paddock.count.mockResolvedValue(1);
    const service = await createService(prisma);

    const { totals } = await service.farmSummary(FARM, ORG);

    expect(totals.headsPerHectare).toBeNull();
    expect(totals.heads).toBe(12);
  });

  it('la alerta de sobrepastoreo dice cuántas cabezas están de más', async () => {
    const prisma = buildPrisma();
    const hace40Dias = new Date(Date.now() - 40 * 86_400_000);
    prisma.paddock.findMany.mockResolvedValue([
      potrero({ occupations: [{ headCount: 40, startDate: hace40Dias, plannedDays: 30 }] }),
    ]);
    prisma.paddock.count.mockResolvedValue(1);
    const service = await createService(prisma);

    const { overgrazed } = await service.farmSummary(FARM, ORG);

    expect(overgrazed).toHaveLength(1);
    expect(overgrazed[0]).toMatchObject({ paddockName: 'La Loma', daysOver: 10, headCount: 37 });
  });

  it('animals() lista solo los animales activos del potrero y de la organización', async () => {
    const prisma = buildPrisma();
    prisma.paddock.findFirst.mockResolvedValue(potrero());
    const service = await createService(prisma);

    await service.animals('p1', ORG);

    expect(prisma.animal.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { paddockId: 'p1', organizationId: ORG, isActive: true },
      }),
    );
  });
});
