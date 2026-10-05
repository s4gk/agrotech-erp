// Tests unitarios de AnimalsService con PrismaService mockeado.
//
// Por qué unitarios y no curl: estos endpoints se escribieron contra el esquema
// nuevo, y el API que corre en producción hasta el despliegue es el binario
// anterior y no los tiene. La verificación por curl queda anotada en la bitácora
// para después del despliegue; lo que se puede blindar ANTES es esto.
import { Test } from '@nestjs/testing';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { AnimalExitReason } from '@prisma/client';
import { AnimalSex } from '@agrotech/shared';
import { AnimalsService } from './animals.service';
import { PrismaService } from '../../prisma/prisma.service';
import { StorageService } from '../../common/storage/storage.service';

type AnyFn = jest.Mock;

function buildPrisma() {
  const tx = {
    animal: { create: jest.fn() as AnyFn, update: jest.fn() as AnyFn },
    animalMovement: { create: jest.fn() as AnyFn },
    animalEvent: { create: jest.fn() as AnyFn },
    animalPhoto: { create: jest.fn() as AnyFn, updateMany: jest.fn() as AnyFn },
  };
  return {
    tx,
    farm: { findFirst: jest.fn() as AnyFn },
    paddock: { findFirst: jest.fn() as AnyFn, findMany: jest.fn() as AnyFn },
    animal: {
      findFirst: jest.fn() as AnyFn,
      findMany: jest.fn() as AnyFn,
      update: jest.fn() as AnyFn,
      count: jest.fn().mockResolvedValue(0) as AnyFn,
    },
    animalMovement: { findMany: jest.fn() as AnyFn },
    animalPhoto: {
      findMany: jest.fn() as AnyFn,
      findFirst: jest.fn() as AnyFn,
      delete: jest.fn() as AnyFn,
    },
    // $transaction interactiva: ejecuta el callback con el `tx` mockeado.
    $transaction: jest.fn((cb: (t: typeof tx) => unknown) => cb(tx)) as AnyFn,
  };
}

/** Almacenamiento simulado: no toca disco, pero conserva el contrato real
 *  (devuelve la ruta pública, y lo que no es data URL lo devuelve tal cual). */
function buildStorage() {
  return {
    publicPrefix: '/uploads',
    saveDataUrl: jest.fn(async (value: string, subdir: string) =>
      value.startsWith('data:') ? `/uploads/${subdir}/foto-1.jpg` : value,
    ) as AnyFn,
    resolveFilePath: jest.fn(
      (subdir: string, filename: string) => `/var/uploads/${subdir}/${filename}`,
    ) as AnyFn,
  };
}

async function createService(
  prisma: ReturnType<typeof buildPrisma>,
  storage: ReturnType<typeof buildStorage> = buildStorage(),
) {
  const moduleRef = await Test.createTestingModule({
    providers: [
      AnimalsService,
      { provide: PrismaService, useValue: prisma },
      { provide: StorageService, useValue: storage },
    ],
  }).compile();
  return moduleRef.get(AnimalsService);
}

const ORG = 'org-1';
const FARM = 'farm-1';
const POTRERO_A = 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa';
const POTRERO_B = 'bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb';

describe('AnimalsService', () => {
  describe('findAll — filtro por potrero', () => {
    it('filtra por el potrero pedido', async () => {
      const prisma = buildPrisma();
      prisma.farm.findFirst.mockResolvedValue({ id: FARM });
      prisma.animal.findMany.mockResolvedValue([]);
      const service = await createService(prisma);

      await service.findAll(FARM, ORG, { paddockId: POTRERO_A });

      expect(prisma.animal.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ paddockId: POTRERO_A }),
        }),
      );
    });

    it('"SIN_POTRERO" busca los que no están en ninguno (paddockId null)', async () => {
      const prisma = buildPrisma();
      prisma.farm.findFirst.mockResolvedValue({ id: FARM });
      prisma.animal.findMany.mockResolvedValue([]);
      const service = await createService(prisma);

      await service.findAll(FARM, ORG, { paddockId: 'SIN_POTRERO' });

      expect(prisma.animal.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ paddockId: null }) }),
      );
    });

    it('rechaza un paddockId que no es UUID en vez de devolver el hato entero', async () => {
      const prisma = buildPrisma();
      prisma.farm.findFirst.mockResolvedValue({ id: FARM });
      const service = await createService(prisma);

      await expect(service.findAll(FARM, ORG, { paddockId: 'la-loma' })).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });
  });

  describe('transfer', () => {
    const dto = { animalIds: ['a1', 'a2'], toPaddockId: POTRERO_B };

    it('rechaza un potrero destino que no es de la finca (anti cross-tenant)', async () => {
      const prisma = buildPrisma();
      prisma.farm.findFirst.mockResolvedValue({ id: FARM });
      prisma.paddock.findFirst.mockResolvedValue(null);
      const service = await createService(prisma);

      await expect(service.transfer(FARM, ORG, dto)).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('es todo o nada: si falta un animal no mueve ninguno', async () => {
      const prisma = buildPrisma();
      prisma.farm.findFirst.mockResolvedValue({ id: FARM });
      prisma.paddock.findFirst.mockResolvedValue({ id: POTRERO_B, name: 'La Loma' });
      prisma.animal.findMany.mockResolvedValue([{ id: 'a1', paddockId: POTRERO_A }]);
      const service = await createService(prisma);

      await expect(service.transfer(FARM, ORG, dto)).rejects.toThrow(/a2/);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('mueve, deja historial y emite el evento TRANSFER por cada animal', async () => {
      const prisma = buildPrisma();
      prisma.farm.findFirst.mockResolvedValue({ id: FARM });
      prisma.paddock.findFirst.mockResolvedValue({ id: POTRERO_B, name: 'La Loma' });
      prisma.animal.findMany.mockResolvedValue([
        { id: 'a1', paddockId: POTRERO_A },
        { id: 'a2', paddockId: null },
      ]);
      const service = await createService(prisma);

      const res = await service.transfer(FARM, ORG, dto, 'user-1');

      expect(res).toMatchObject({ moved: 2, alreadyThere: 0, toPaddockId: POTRERO_B });
      expect(prisma.tx.animalMovement.create).toHaveBeenCalledTimes(2);
      expect(prisma.tx.animal.update).toHaveBeenCalledTimes(2);
      expect(prisma.tx.animalEvent.create).toHaveBeenCalledTimes(2);
      // El movimiento guarda DE DÓNDE venía, que es lo que el potrero solo no dice.
      expect(prisma.tx.animalMovement.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            animalId: 'a1',
            fromPaddockId: POTRERO_A,
            toPaddockId: POTRERO_B,
            createdById: 'user-1',
          }),
        }),
      );
      expect(prisma.tx.animalEvent.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            eventType: 'TRANSFER',
            data: expect.objectContaining({ toPaddockId: POTRERO_B }),
          }),
        }),
      );
    });

    it('no vuelve a mover a los que ya estaban en ese potrero', async () => {
      const prisma = buildPrisma();
      prisma.farm.findFirst.mockResolvedValue({ id: FARM });
      prisma.paddock.findFirst.mockResolvedValue({ id: POTRERO_B, name: 'La Loma' });
      prisma.animal.findMany.mockResolvedValue([
        { id: 'a1', paddockId: POTRERO_B },
        { id: 'a2', paddockId: POTRERO_A },
      ]);
      const service = await createService(prisma);

      const res = await service.transfer(FARM, ORG, dto);

      expect(res).toMatchObject({ moved: 1, alreadyThere: 1 });
      expect(prisma.tx.animalMovement.create).toHaveBeenCalledTimes(1);
    });

    it('si nadie se mueve no abre transacción ni escribe eventos de humo', async () => {
      const prisma = buildPrisma();
      prisma.farm.findFirst.mockResolvedValue({ id: FARM });
      prisma.paddock.findFirst.mockResolvedValue({ id: POTRERO_B, name: 'La Loma' });
      prisma.animal.findMany.mockResolvedValue([
        { id: 'a1', paddockId: POTRERO_B },
        { id: 'a2', paddockId: POTRERO_B },
      ]);
      const service = await createService(prisma);

      const res = await service.transfer(FARM, ORG, dto);

      expect(res).toMatchObject({ moved: 0, alreadyThere: 2 });
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('toPaddockId null saca al animal del potrero sin ponerle otro', async () => {
      const prisma = buildPrisma();
      prisma.farm.findFirst.mockResolvedValue({ id: FARM });
      prisma.animal.findMany.mockResolvedValue([{ id: 'a1', paddockId: POTRERO_A }]);
      const service = await createService(prisma);

      const res = await service.transfer(FARM, ORG, { animalIds: ['a1'], toPaddockId: null });

      expect(res.moved).toBe(1);
      // Sin destino no hay potrero que validar.
      expect(prisma.paddock.findFirst).not.toHaveBeenCalled();
      expect(prisma.tx.animal.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: { paddockId: null } }),
      );
    });
  });

  describe('exit — la baja con motivo', () => {
    it('no existe el animal → 404', async () => {
      const prisma = buildPrisma();
      prisma.animal.findFirst.mockResolvedValue(null);
      const service = await createService(prisma);

      await expect(
        service.exit('a1', ORG, { reason: AnimalExitReason.SALE }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('no deja dar de baja dos veces al mismo animal', async () => {
      const prisma = buildPrisma();
      prisma.animal.findFirst.mockResolvedValue({ id: 'a1', isActive: false, paddockId: null });
      const service = await createService(prisma);

      await expect(
        service.exit('a1', ORG, { reason: AnimalExitReason.DEATH }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('guarda motivo y fecha, y lo saca del potrero para que deje de contar cabezas', async () => {
      const prisma = buildPrisma();
      prisma.animal.findFirst.mockResolvedValue({ id: 'a1', isActive: true, paddockId: POTRERO_A });
      prisma.tx.animal.update.mockResolvedValue({ id: 'a1' });
      const service = await createService(prisma);

      await service.exit('a1', ORG, {
        reason: AnimalExitReason.SALE,
        exitDate: '2026-08-20',
        notes: 'Frigorífico del Norte',
      });

      expect(prisma.tx.animal.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            isActive: false,
            exitReason: AnimalExitReason.SALE,
            exitNotes: 'Frigorífico del Norte',
            paddockId: null,
          }),
        }),
      );
    });

    it.each([
      [AnimalExitReason.SALE, 'SALE'],
      [AnimalExitReason.DEATH, 'DEATH'],
      // Hurto y descarte no tienen tipo propio en el event store: van como NOTE
      // con el motivo dentro, y así no hay que migrar el enum de eventos.
      [AnimalExitReason.THEFT, 'NOTE'],
      [AnimalExitReason.CULL, 'NOTE'],
    ])('con motivo %s emite el evento %s', async (reason, eventType) => {
      const prisma = buildPrisma();
      prisma.animal.findFirst.mockResolvedValue({ id: 'a1', isActive: true, paddockId: null });
      prisma.tx.animal.update.mockResolvedValue({ id: 'a1' });
      const service = await createService(prisma);

      await service.exit('a1', ORG, { reason });

      expect(prisma.tx.animalEvent.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ eventType, data: expect.objectContaining({ exitReason: reason }) }),
        }),
      );
    });
  });

  describe('importFromFile', () => {
    const CSV_20 = [
      'Chapeta;Nombre;Sexo;Nacimiento;Potrero',
      ...Array.from({ length: 20 }, (_, i) =>
        `CO-${String(i + 1).padStart(3, '0')};Vaca ${i + 1};${i % 2 ? 'Macho' : 'Hembra'};15/03/2022;La Loma`,
      ),
    ].join('\n');

    function prismaConFinca() {
      const prisma = buildPrisma();
      prisma.farm.findFirst.mockResolvedValue({ id: FARM });
      prisma.animal.findMany.mockResolvedValue([]);
      prisma.paddock.findMany.mockResolvedValue([{ id: POTRERO_A, name: 'La Loma' }]);
      return prisma;
    }

    it('sin confirm NO escribe nada: solo devuelve el resumen', async () => {
      const prisma = prismaConFinca();
      const service = await createService(prisma);

      const res = await service.importFromFile(FARM, ORG, { content: CSV_20 });

      expect(res).toMatchObject({ total: 20, nuevos: 20, conErrores: 0, confirmado: false, creados: 0 });
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('resuelve el potrero por su nombre', async () => {
      const prisma = prismaConFinca();
      const service = await createService(prisma);

      const res = await service.importFromFile(FARM, ORG, { content: CSV_20 });

      expect(res.filas[0].paddockId).toBe(POTRERO_A);
    });

    it('si el potrero del archivo no existe avisa, pero no bloquea la fila', async () => {
      const prisma = prismaConFinca();
      prisma.paddock.findMany.mockResolvedValue([]);
      const service = await createService(prisma);

      const res = await service.importFromFile(FARM, ORG, {
        content: 'Chapeta;Sexo;Potrero\nCO-1;H;El Guayabo\n',
      });

      expect(res.filas[0].estado).toBe('NUEVO');
      expect(res.filas[0].paddockId).toBeNull();
      expect(res.filas[0].avisos[0]).toContain('El Guayabo');
    });

    it('marca las chapetas que ya existen en la finca', async () => {
      const prisma = prismaConFinca();
      // La misma chapeta escrita distinto ("CO 001" vs "CO-001") sigue siendo la misma.
      prisma.animal.findMany.mockResolvedValue([{ officialTag: 'CO 001', privateTag: null }]);
      const service = await createService(prisma);

      const res = await service.importFromFile(FARM, ORG, { content: CSV_20 });

      expect(res.duplicadosEnFinca).toBe(1);
      expect(res.nuevos).toBe(19);
      expect(res.filas[0].estado).toBe('DUPLICADO_EN_FINCA');
    });

    it('marca las chapetas repetidas dentro del propio archivo', async () => {
      const prisma = prismaConFinca();
      const service = await createService(prisma);

      const res = await service.importFromFile(FARM, ORG, {
        content: 'Chapeta;Sexo\nCO-1;H\nCO-1;M\n',
      });

      expect(res.nuevos).toBe(1);
      expect(res.duplicadosEnArchivo).toBe(1);
      expect(res.filas[1].estado).toBe('DUPLICADO_EN_ARCHIVO');
    });

    it('separa las filas con error de las buenas en vez de rechazar el archivo entero', async () => {
      const prisma = prismaConFinca();
      const service = await createService(prisma);

      const res = await service.importFromFile(FARM, ORG, {
        content: 'Chapeta;Sexo\nCO-1;H\nCO-2;marciano\n',
      });

      expect(res.nuevos).toBe(1);
      expect(res.conErrores).toBe(1);
      expect(res.filas[1].errores[0]).toContain('Sexo no reconocido');
    });

    it('con confirm crea los 20 animales, su evento de ingreso y su traslado de entrada', async () => {
      const prisma = prismaConFinca();
      prisma.tx.animal.create.mockImplementation(({ data }: { data: { officialTag: string } }) =>
        Promise.resolve({ id: `id-${data.officialTag}` }),
      );
      const service = await createService(prisma);

      const res = await service.importFromFile(FARM, ORG, { content: CSV_20, confirm: true });

      expect(res).toMatchObject({ confirmado: true, creados: 20 });
      expect(prisma.tx.animal.create).toHaveBeenCalledTimes(20);
      expect(prisma.tx.animalEvent.create).toHaveBeenCalledTimes(20);
      // Los 20 traen potrero en el archivo, así que los 20 nacen con su movimiento.
      expect(prisma.tx.animalMovement.create).toHaveBeenCalledTimes(20);
      expect(prisma.tx.animal.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            farmId: FARM,
            organizationId: ORG,
            officialTag: 'CO-001',
            sex: AnimalSex.FEMALE,
            paddockId: POTRERO_A,
          }),
        }),
      );
    });

    it('no importa las filas malas ni las repetidas aunque venga confirm', async () => {
      const prisma = prismaConFinca();
      prisma.tx.animal.create.mockResolvedValue({ id: 'x' });
      const service = await createService(prisma);

      await service.importFromFile(FARM, ORG, {
        content: 'Chapeta;Sexo\nCO-1;H\nCO-1;H\nCO-2;marciano\n',
        confirm: true,
      });

      expect(prisma.tx.animal.create).toHaveBeenCalledTimes(1);
    });

    it('con todas las filas malas no escribe nada y lo dice', async () => {
      const prisma = prismaConFinca();
      const service = await createService(prisma);

      await expect(
        service.importFromFile(FARM, ORG, { content: 'Chapeta;Sexo\nCO-1;marciano\n', confirm: true }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('un archivo sin filas de datos se rechaza con un mensaje claro', async () => {
      const prisma = prismaConFinca();
      const service = await createService(prisma);

      await expect(service.importFromFile(FARM, ORG, { content: 'Chapeta;Sexo\n' })).rejects.toThrow(
        /ninguna fila/,
      );
    });

    it('no deja importar a una finca de otra organización', async () => {
      const prisma = prismaConFinca();
      prisma.farm.findFirst.mockResolvedValue(null);
      const service = await createService(prisma);

      await expect(service.importFromFile(FARM, ORG, { content: CSV_20 })).rejects.toThrow();
    });
  });

  describe('fotos del animal', () => {
    const ANIMAL = 'animal-1';

    it('guarda la foto, la deja como principal y devuelve la URL ya servida', async () => {
      const prisma = buildPrisma();
      const storage = buildStorage();
      prisma.animal.findFirst.mockResolvedValue({ id: ANIMAL });
      prisma.tx.animalPhoto.create.mockImplementation(async ({ data }: { data: unknown }) => ({
        id: 'foto-1',
        ...(data as Record<string, unknown>),
      }));
      const service = await createService(prisma, storage);

      const foto = await service.addPhoto(FARM, ORG, ANIMAL, {
        dataUrl: 'data:image/jpeg;base64,AAAA',
      });

      expect(storage.saveDataUrl).toHaveBeenCalledWith(
        'data:image/jpeg;base64,AAAA',
        'animals/photos',
      );
      // Las demás dejan de ser principales antes de crear la nueva.
      expect(prisma.tx.animalPhoto.updateMany).toHaveBeenCalledWith({
        where: { animalId: ANIMAL },
        data: { isPrimary: false },
      });
      // La ruta de /uploads NO se filtra al cliente: sale la del endpoint aislado.
      expect(foto.url).toBe(`/api/v1/farms/${FARM}/animals/${ANIMAL}/photos/foto-1.jpg`);
    });

    it('rechaza que le manden una URL en vez de una foto', async () => {
      const prisma = buildPrisma();
      prisma.animal.findFirst.mockResolvedValue({ id: ANIMAL });
      const service = await createService(prisma);

      await expect(
        service.addPhoto(FARM, ORG, ANIMAL, { dataUrl: 'https://otro-sitio/foto.jpg' }),
      ).rejects.toThrow(BadRequestException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('no sirve la foto de un animal de otra finca (IDOR)', async () => {
      const prisma = buildPrisma();
      prisma.animal.findFirst.mockResolvedValue(null); // no es de esta finca/organización
      const service = await createService(prisma);

      await expect(
        service.resolvePhotoFile(FARM, ORG, ANIMAL, 'foto-1.jpg'),
      ).rejects.toThrow(NotFoundException);
      expect(prisma.animalPhoto.findMany).not.toHaveBeenCalled();
    });

    it('no sirve un archivo que ese animal no referencia', async () => {
      const prisma = buildPrisma();
      prisma.animal.findFirst.mockResolvedValue({ id: ANIMAL });
      prisma.animalPhoto.findMany.mockResolvedValue([
        { url: '/uploads/animals/photos/la-suya.jpg' },
      ]);
      const service = await createService(prisma);

      await expect(
        service.resolvePhotoFile(FARM, ORG, ANIMAL, 'la-de-otro.jpg'),
      ).rejects.toThrow(NotFoundException);
    });

    it('sirve la foto que sí es suya', async () => {
      const prisma = buildPrisma();
      const storage = buildStorage();
      prisma.animal.findFirst.mockResolvedValue({ id: ANIMAL });
      prisma.animalPhoto.findMany.mockResolvedValue([
        { url: '/uploads/animals/photos/la-suya.jpg' },
      ]);
      const service = await createService(prisma, storage);

      const ruta = await service.resolvePhotoFile(FARM, ORG, ANIMAL, 'la-suya.jpg');

      expect(storage.resolveFilePath).toHaveBeenCalledWith('animals/photos', 'la-suya.jpg');
      expect(ruta).toBe('/var/uploads/animals/photos/la-suya.jpg');
    });
  });
});

// ─── Alta con id del cliente (cola offline) ──────────────────────────────────
// El teléfono genera el id del animal apuntado sin señal para poder encolar su
// pesaje detrás. Al subir, el reintento no puede chocar ni duplicar.
describe('AnimalsService.create con id del cliente', () => {
  const ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

  it('usa el id del cliente al crear', async () => {
    const prisma = buildPrisma() as any;
    prisma.farm.findFirst.mockResolvedValue({ id: FARM });
    prisma.animal.findFirst.mockResolvedValue(null);
    prisma.animal.create = jest.fn(async ({ data }: any) => data);
    const service = await createService(prisma);

    const out: any = await service.create(FARM, ORG, { id: ID, sex: AnimalSex.FEMALE, name: 'Lucera' } as any);
    expect(out.id).toBe(ID);
    expect(prisma.animal.findFirst).toHaveBeenCalledWith({ where: { id: ID, organizationId: ORG } });
  });

  it('si el id ya existe en la organización, devuelve ese animal sin crear otro', async () => {
    const prisma = buildPrisma() as any;
    prisma.farm.findFirst.mockResolvedValue({ id: FARM });
    prisma.animal.findFirst.mockResolvedValue({ id: ID, name: 'Lucera' });
    prisma.animal.create = jest.fn();
    const service = await createService(prisma);

    const out: any = await service.create(FARM, ORG, { id: ID, sex: AnimalSex.FEMALE } as any);
    expect(out).toEqual({ id: ID, name: 'Lucera' });
    expect(prisma.animal.create).not.toHaveBeenCalled();
  });
});

describe('AnimalsService.update', () => {
  it('no deja cambiar id, organización ni finca por PATCH', async () => {
    const prisma = buildPrisma() as any;
    prisma.animal.findFirst.mockResolvedValue({ id: 'a1', farmId: FARM, photos: [] });
    const service = await createService(prisma);

    await service.update('a1', ORG, {
      id: 'otro', organizationId: 'org-ajena', farmId: 'finca-ajena', name: 'Nueva',
    } as any);
    const data = prisma.animal.update.mock.calls[0][0].data;
    expect(data).toMatchObject({ name: 'Nueva' });
    expect(data).not.toHaveProperty('id');
    expect(data).not.toHaveProperty('organizationId');
    expect(data).not.toHaveProperty('farmId');
  });
});
