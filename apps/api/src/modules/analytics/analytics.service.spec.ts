// Tests unitarios de AnalyticsService con PrismaService mockeado. Se instancia el
// service directo (el decorador @Cron de nightlySnapshot queda inerte sin ScheduleModule).
import { AnalyticsService } from './analytics.service';
import { PrismaService } from '../../prisma/prisma.service';

type AnyFn = jest.Mock;

function buildPrisma() {
  return {
    animal: { count: jest.fn() as AnyFn, aggregate: jest.fn() as AnyFn },
    animalEvent: { count: jest.fn() as AnyFn, findMany: jest.fn() as AnyFn },
    financialMovement: { findMany: jest.fn() as AnyFn },
    sale: { aggregate: jest.fn() as AnyFn },
    farm: { findMany: jest.fn() as AnyFn },
    farmKpiSnapshot: { upsert: jest.fn() as AnyFn, findMany: jest.fn() as AnyFn },
  };
}

function makeService(prisma: ReturnType<typeof buildPrisma>) {
  return new AnalyticsService(prisma as unknown as PrismaService);
}

const ORG = 'org1';

describe('AnalyticsService', () => {
  describe('computeFarmKpis', () => {
    function wireCounts(prisma: ReturnType<typeof buildPrisma>) {
      // El orden de los count() en el Promise.all:
      // total, females, males, pregnant, lactating, calvesYtd, birthsLast12m
      prisma.animal.count
        .mockResolvedValueOnce(50) // total
        .mockResolvedValueOnce(30) // females
        .mockResolvedValueOnce(20) // males
        .mockResolvedValueOnce(12) // pregnant
        .mockResolvedValueOnce(8); // lactating
      prisma.animalEvent.count
        .mockResolvedValueOnce(5) // calvesYtd
        .mockResolvedValueOnce(9); // birthsLast12m
      prisma.animal.aggregate
        .mockResolvedValueOnce({ _sum: { currentWeightKg: 12000 } }) // weightAgg
        .mockResolvedValueOnce({ _avg: { dailyWeightGainKg: 0.85 } }); // gainAgg
    }

    it('deriva los KPIs (income/expense/net) y agregados a partir de los datos mockeados', async () => {
      const prisma = buildPrisma();
      wireCounts(prisma);
      prisma.financialMovement.findMany.mockResolvedValue([
        { type: 'INCOME', amount: 1000 },
        { type: 'INCOME', amount: 500 },
        { type: 'EXPENSE', amount: 300 },
      ]);
      prisma.sale.aggregate.mockResolvedValue({ _sum: { totalAmount: 700 } });
      // avgCalvingInterval: dos partos de la misma madre con 400 días de diferencia
      const d1 = new Date('2024-01-01');
      const d2 = new Date('2025-02-04'); // ~400 días
      prisma.animalEvent.findMany.mockResolvedValue([
        { animalId: 'dam1', eventDate: d1 },
        { animalId: 'dam1', eventDate: d2 },
      ]);

      const k = await makeService(prisma).computeFarmKpis(ORG, 'farm1');

      expect(k.totalAnimals).toBe(50);
      expect(k.females).toBe(30);
      expect(k.males).toBe(20);
      expect(k.pregnant).toBe(12);
      expect(k.lactating).toBe(8);
      expect(k.calvesYtd).toBe(5);
      expect(k.birthsLast12m).toBe(9);
      expect(k.totalWeightKg).toBe(12000);
      expect(k.avgDailyGainKg).toBe(0.85);
      expect(k.incomeYtd).toBe(1500);
      expect(k.expenseYtd).toBe(300);
      expect(k.netYtd).toBe(1200);
      expect(k.milkSalesYtd).toBe(700);
      const expectedIep = (d2.getTime() - d1.getTime()) / 86_400_000;
      expect(k.avgCalvingInterval).toBeCloseTo(expectedIep, 5);
    });

    it('devuelve null en agregados vacíos y avgCalvingInterval sin ≥2 partos', async () => {
      const prisma = buildPrisma();
      prisma.animal.count.mockResolvedValue(0);
      prisma.animalEvent.count.mockResolvedValue(0);
      prisma.animal.aggregate
        .mockResolvedValueOnce({ _sum: { currentWeightKg: null } })
        .mockResolvedValueOnce({ _avg: { dailyWeightGainKg: null } });
      prisma.financialMovement.findMany.mockResolvedValue([]);
      prisma.sale.aggregate.mockResolvedValue({ _sum: { totalAmount: null } });
      prisma.animalEvent.findMany.mockResolvedValue([{ animalId: 'dam1', eventDate: new Date() }]); // 1 solo parto

      const k = await makeService(prisma).computeFarmKpis(ORG, 'farm1');
      expect(k.totalWeightKg).toBeNull();
      expect(k.avgDailyGainKg).toBeNull();
      expect(k.avgCalvingInterval).toBeNull();
      expect(k.milkSalesYtd).toBe(0);
      expect(k.netYtd).toBe(0);
    });
  });

  describe('snapshotAllFarms (procesa todas las fincas en lotes de 10)', () => {
    it('hace upsert de TODAS las fincas, incluso pasando del tamaño de lote', async () => {
      const prisma = buildPrisma();
      const N = 23; // > 2 lotes de 10
      const farms = Array.from({ length: N }, (_, i) => ({ id: `f${i}`, organizationId: `o${i}` }));
      prisma.farm.findMany.mockResolvedValue(farms);
      // computeFarmKpis hace 5 count + 2 count(events) + 2 aggregate + findMany + sale.aggregate + findMany(IEP)
      prisma.animal.count.mockResolvedValue(1);
      prisma.animalEvent.count.mockResolvedValue(0);
      prisma.animal.aggregate.mockResolvedValue({ _sum: { currentWeightKg: null }, _avg: { dailyWeightGainKg: null } });
      prisma.financialMovement.findMany.mockResolvedValue([]);
      prisma.sale.aggregate.mockResolvedValue({ _sum: { totalAmount: null } });
      prisma.animalEvent.findMany.mockResolvedValue([]);
      prisma.farmKpiSnapshot.upsert.mockResolvedValue({});

      const out = await makeService(prisma).snapshotAllFarms();

      expect(out.farms).toBe(N);
      expect(prisma.farmKpiSnapshot.upsert).toHaveBeenCalledTimes(N);
      // No se salta ninguna finca: cada id aparece exactamente una vez
      const upsertedFarmIds = prisma.farmKpiSnapshot.upsert.mock.calls.map(
        (c: any[]) => c[0].where.farmId_snapshotDate.farmId,
      );
      expect(new Set(upsertedFarmIds).size).toBe(N);
      expect(upsertedFarmIds.sort()).toEqual(farms.map((f) => f.id).sort());
    });
  });

  describe('farmComparison', () => {
    it('procesa todas las fincas y calcula stockingRate/pregnancyRate por finca', async () => {
      const prisma = buildPrisma();
      prisma.farm.findMany.mockResolvedValue([
        { id: 'fa', name: 'A', hectares: 10, farmType: 'CATTLE' },
        { id: 'fb', name: 'B', hectares: null, farmType: 'CATTLE' },
      ]);
      // computeFarmKpis: total=20, females=10, males=10, pregnant=5, lactating=0
      prisma.animal.count
        .mockResolvedValue(0)
        .mockResolvedValueOnce(20)
        .mockResolvedValueOnce(10)
        .mockResolvedValueOnce(10)
        .mockResolvedValueOnce(5)
        .mockResolvedValueOnce(0)
        // segunda finca: total=0
        .mockResolvedValueOnce(0)
        .mockResolvedValueOnce(0)
        .mockResolvedValueOnce(0)
        .mockResolvedValueOnce(0)
        .mockResolvedValueOnce(0);
      prisma.animalEvent.count.mockResolvedValue(0);
      prisma.animal.aggregate.mockResolvedValue({ _sum: { currentWeightKg: null }, _avg: { dailyWeightGainKg: null } });
      prisma.financialMovement.findMany.mockResolvedValue([]);
      prisma.sale.aggregate.mockResolvedValue({ _sum: { totalAmount: null } });
      prisma.animalEvent.findMany.mockResolvedValue([]);

      const rows = await makeService(prisma).farmComparison(ORG);

      expect(rows).toHaveLength(2);
      const a = rows.find((r) => r.farmId === 'fa')!;
      expect(a.stockingRate).toBe(2); // 20 cabezas / 10 ha
      expect(a.pregnancyRate).toBe(50); // 5/10*100
      const b = rows.find((r) => r.farmId === 'fb')!;
      expect(b.stockingRate).toBeNull(); // sin hectáreas
      expect(b.pregnancyRate).toBe(0); // sin hembras
    });
  });

  describe('kpiTrend (agrega snapshots por fecha)', () => {
    it('suma fincas dentro de la misma fecha', async () => {
      const prisma = buildPrisma();
      const day = new Date('2026-05-01T00:00:00.000Z');
      prisma.farmKpiSnapshot.findMany.mockResolvedValue([
        { snapshotDate: day, totalAnimals: 10, netYtd: 100, milkSalesYtd: 50, calvesYtd: 2 },
        { snapshotDate: day, totalAnimals: 5, netYtd: 25, milkSalesYtd: 10, calvesYtd: 1 },
      ]);
      const out = await makeService(prisma).kpiTrend(ORG);
      expect(out).toHaveLength(1);
      expect(out[0]).toEqual({ date: '2026-05-01', totalAnimals: 15, netYtd: 125, milkSalesYtd: 60, calvesYtd: 3 });
    });
  });
});
