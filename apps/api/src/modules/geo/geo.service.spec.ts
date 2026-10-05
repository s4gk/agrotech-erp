// Tests unitarios de GeoService (lindero de la finca y borrado de polígonos)
// con PrismaService mockeado.
import { NotFoundException, BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { GeoService } from './geo.service';
import { PrismaService } from '../../prisma/prisma.service';

function buildPrisma() {
  return {
    farm: { findFirst: jest.fn(), update: jest.fn((a: { data: any }) => Promise.resolve(a.data)) },
    paddock: { findFirst: jest.fn(), update: jest.fn((a: { data: any }) => Promise.resolve(a.data)) },
  };
}

const ORG = 'org1';
// Cuadrado de 0,01° × 0,01° cerca de Montería (≈ 1,1 km de lado → ≈ 121,6 ha).
const SQUARE = {
  type: 'Polygon',
  coordinates: [[[-75.94, 8.6], [-75.93, 8.6], [-75.93, 8.61], [-75.94, 8.61], [-75.94, 8.6]]],
};

describe('GeoService · lindero', () => {
  let prisma: ReturnType<typeof buildPrisma>;
  let service: GeoService;

  beforeEach(() => {
    prisma = buildPrisma();
    service = new GeoService(prisma as unknown as PrismaService);
  });

  it('guarda el lindero con su área medida', async () => {
    prisma.farm.findFirst.mockResolvedValue({ id: 'f1', latitude: 8.6, longitude: -75.9 });
    const data = (await service.setFarmBoundary(ORG, 'f1', SQUARE)) as unknown as { boundaryAreaHa: number; latitude?: number };
    expect(data.boundaryAreaHa).toBeGreaterThan(120);
    expect(data.boundaryAreaHa).toBeLessThan(123);
    // Ya tenía ubicación: no se la cambia.
    expect(data.latitude).toBeUndefined();
  });

  it('si la finca no tenía ubicación, toma el centro del lindero', async () => {
    prisma.farm.findFirst.mockResolvedValue({ id: 'f1', latitude: null, longitude: null });
    const data = (await service.setFarmBoundary(ORG, 'f1', SQUARE)) as unknown as { latitude: number; longitude: number };
    expect(data.latitude).toBeCloseTo(8.605, 4);
    expect(data.longitude).toBeCloseTo(-75.935, 4);
  });

  it('no deja tocar una finca de otra organización', async () => {
    prisma.farm.findFirst.mockResolvedValue(null);
    await expect(service.setFarmBoundary(ORG, 'ajena', SQUARE)).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.farm.findFirst).toHaveBeenCalledWith({ where: { id: 'ajena', organizationId: ORG } });
    expect(prisma.farm.update).not.toHaveBeenCalled();
  });

  it('rechaza un polígono de menos de 3 vértices', async () => {
    prisma.farm.findFirst.mockResolvedValue({ id: 'f1' });
    const bad = { type: 'Polygon', coordinates: [[[-75.94, 8.6], [-75.93, 8.6], [-75.94, 8.6]]] };
    await expect(service.setFarmBoundary(ORG, 'f1', bad)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('quitar el lindero lo borra de verdad (DbNull, no undefined)', async () => {
    prisma.farm.findFirst.mockResolvedValue({ id: 'f1' });
    await service.clearFarmBoundary(ORG, 'f1');
    expect((prisma.farm.update.mock.calls[0] as any[])[0].data).toEqual({ boundary: Prisma.DbNull, boundaryAreaHa: null });
  });

  it('quitar el polígono de un potrero lo borra de verdad', async () => {
    // Antes mandaba `geometry: undefined`, que Prisma interpreta como «no tocar».
    prisma.paddock.findFirst.mockResolvedValue({ id: 'p1' });
    await service.clearPaddockGeometry(ORG, 'p1');
    expect((prisma.paddock.update.mock.calls[0] as any[])[0].data.geometry).toBe(Prisma.DbNull);
  });
});
