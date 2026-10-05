// Índice de chapetas para resolver el lector RFID en el teléfono sin señal.
import { RfidAssignmentService } from './rfid-assignment.service';

describe('RfidAssignmentService.tagIndex', () => {
  function build(rows: unknown[]) {
    const prisma = { rfidAssignment: { findMany: jest.fn().mockResolvedValue(rows) } };
    const service = new RfidAssignmentService(prisma as any, {} as any, {} as any);
    return { prisma, service };
  }

  it('devuelve solo EPC → animal de asignaciones vigentes de chapetas activas', async () => {
    const { prisma, service } = build([{ animalId: 'a1', tag: { epc: '170000000000123' } }]);
    const out = await service.tagIndex('org-1');
    expect(out).toEqual([{ epc: '170000000000123', animalId: 'a1' }]);
    const where = prisma.rfidAssignment.findMany.mock.calls[0][0].where;
    expect(where).toEqual({ organizationId: 'org-1', removedAt: null, tag: { status: 'ACTIVE' } });
  });

  it('filtra por finca cuando se pide', async () => {
    const { prisma, service } = build([]);
    await service.tagIndex('org-1', 'farm-1');
    expect(prisma.rfidAssignment.findMany.mock.calls[0][0].where.animal).toEqual({ farmId: 'farm-1' });
  });
});
