import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { Prisma, AnimalExitReason } from '@prisma/client';
import * as path from 'path';
import { PrismaService } from '../../prisma/prisma.service';
import { StorageService } from '../../common/storage/storage.service';
import { CreateAnimalDto } from './dto/create-animal.dto';
import { QueryAnimalsDto } from './dto/query-animals.dto';
import { TransferAnimalsDto } from './dto/transfer-animals.dto';
import { ExitAnimalDto } from './dto/exit-animal.dto';
import { ImportAnimalsDto, ImportFormat } from './dto/import-animals.dto';
import { AddAnimalPhotoDto } from './dto/add-animal-photo.dto';
import { claveChapeta, parsearCsv, parsearMatriz } from './lib/animal-import';
import { AnimalSex, AnimalEventType, FemaleAnimalStatus, MaleAnimalStatus } from '@agrotech/shared';

/** Etiqueta de cada fila del archivo en el resumen de importación. */
export type EstadoFilaImport = 'NUEVO' | 'DUPLICADO_EN_FINCA' | 'DUPLICADO_EN_ARCHIVO' | 'ERROR';

const SIN_POTRERO = 'SIN_POTRERO';
const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_FILAS_IMPORT = 5000;
/** Subcarpeta de uploads donde viven las fotos del ganado. */
const SUBDIR_FOTOS = 'animals/photos';

@Injectable()
export class AnimalsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  async create(farmId: string, organizationId: string, dto: CreateAnimalDto) {
    await this.assertFarmAccess(farmId, organizationId);

    // Alta con id del cliente que ya existe: es el reintento de la cola
    // offline (o el mismo animal apuntado dos veces desde el teléfono). Se
    // devuelve el que hay en vez de chocar con la clave primaria.
    if (dto.id) {
      const previo = await this.prisma.animal.findFirst({ where: { id: dto.id, organizationId } });
      if (previo) return previo;
    }

    const initialStatus = this.getInitialStatus(dto.sex);

    return this.prisma.animal.create({
      data: {
        ...dto,
        birthDate: dto.birthDate ? new Date(dto.birthDate) : undefined,
        farmId,
        organizationId,
        femaleStatus: dto.sex === AnimalSex.FEMALE
          ? (dto.femaleStatus ?? initialStatus as FemaleAnimalStatus)
          : undefined,
        maleStatus: dto.sex === AnimalSex.MALE
          ? (dto.maleStatus ?? initialStatus as MaleAnimalStatus)
          : undefined,
      },
    });
  }

  async findAll(farmId: string, organizationId: string, query: QueryAnimalsDto) {
    await this.assertFarmAccess(farmId, organizationId);

    const { page = 1, limit = 50, search, sex, status, paddockId } = query;
    const skip = (page - 1) * limit;

    const where: Prisma.AnimalWhereInput = {
      farmId,
      organizationId,
      isActive: true,
      ...(paddockId && { paddockId: this.resolverFiltroPotrero(paddockId) }),
      ...(sex && { sex }),
      ...(status && {
        OR: [
          { femaleStatus: status as FemaleAnimalStatus },
          { maleStatus: status as MaleAnimalStatus },
        ],
      }),
      ...(search && {
        OR: [
          { officialTag: { contains: search, mode: 'insensitive' } },
          { privateTag: { contains: search, mode: 'insensitive' } },
          { name: { contains: search, mode: 'insensitive' } },
        ],
      }),
    };

    const [data, total] = await Promise.all([
      this.prisma.animal.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          sire: { select: { id: true, name: true, officialTag: true } },
          dam: { select: { id: true, name: true, officialTag: true } },
          paddock: { select: { id: true, name: true } },
          _count: { select: { events: true } },
        },
      }),
      this.prisma.animal.count({ where }),
    ]);

    return {
      data,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
        hasNextPage: page * limit < total,
        hasPreviousPage: page > 1,
      },
    };
  }

  async findOne(id: string, organizationId: string) {
    const animal = await this.prisma.animal.findFirst({
      where: { id, organizationId, isActive: true },
      include: {
        sire: { select: { id: true, name: true, officialTag: true, breed: true } },
        dam: { select: { id: true, name: true, officialTag: true, breed: true } },
        paddock: { select: { id: true, name: true } },
        movements: {
          orderBy: { movedAt: 'desc' },
          take: 20,
          include: {
            fromPaddock: { select: { id: true, name: true } },
            toPaddock: { select: { id: true, name: true } },
          },
        },
        photos: true,
        events: {
          orderBy: { eventDate: 'desc' },
          take: 50,
        },
      },
    });

    if (!animal) throw new NotFoundException('Animal not found');
    return { ...animal, photos: animal.photos.map((f) => this.conUrlServida(animal.farmId, animal.id, f)) };
  }

  async update(id: string, organizationId: string, dto: Partial<CreateAnimalDto>) {
    await this.findOne(id, organizationId);

    // `Partial<CreateAnimalDto>` se borra en tiempo de ejecución y el
    // ValidationPipe no lo valida: el cuerpo llega tal cual. Se quitan a mano
    // las claves que nunca se cambian por aquí (la identidad y el tenant); si
    // no, un PATCH podía reescribir el id o mover el animal de organización.
    const { id: _id, organizationId: _org, farmId: _farm, ...cambios } = dto as Partial<CreateAnimalDto> & {
      organizationId?: unknown;
      farmId?: unknown;
    };

    return this.prisma.animal.update({
      where: { id },
      data: {
        ...cambios,
        birthDate: cambios.birthDate ? new Date(cambios.birthDate) : undefined,
      },
    });
  }

  async softDelete(id: string, organizationId: string) {
    await this.findOne(id, organizationId);
    return this.prisma.animal.update({
      where: { id },
      data: { isActive: false },
    });
  }

  // ─── Fotos del animal ──────────────────────────────────────────────────────

  /**
   * Guarda la foto del animal en disco y deja en la base solo la URL.
   *
   * El modelo `AnimalPhoto` existía desde el primer día y no lo escribía nadie:
   * quien reconoce a la vaca por la cara tenía la foto en la galería del
   * celular y ahí se quedaba. El camino es el mismo que ya usan los peritajes
   * (`StorageService`), así que no aparece un segundo sitio donde se guarden
   * imágenes.
   *
   * La última foto manda salvo que se diga lo contrario: en el corral se toma
   * una foto nueva cuando la vieja ya no se parece al animal.
   */
  async addPhoto(
    farmId: string,
    organizationId: string,
    animalId: string,
    dto: AddAnimalPhotoDto,
  ) {
    await this.assertAnimalDeLaFinca(animalId, farmId, organizationId);

    const url = await this.storage.saveDataUrl(dto.dataUrl, SUBDIR_FOTOS);
    if (!url.startsWith(`${this.storage.publicPrefix}/${SUBDIR_FOTOS}/`)) {
      // saveDataUrl es idempotente y devuelve tal cual lo que no sea data URL.
      // Aquí eso significa que nos mandaron una URL, no una foto.
      throw new BadRequestException('Manda la foto como data URL de imagen');
    }

    const principal = dto.isPrimary !== false;
    const foto = await this.prisma.$transaction(async (tx) => {
      if (principal) {
        await tx.animalPhoto.updateMany({ where: { animalId }, data: { isPrimary: false } });
      }
      return tx.animalPhoto.create({ data: { animalId, url, isPrimary: principal } });
    });

    return this.conUrlServida(farmId, animalId, foto);
  }

  /** Quita una foto del animal. El archivo en disco se queda: borrarlo no
   *  devuelve nada y sí puede dejar un enlace roto en una copia de seguridad. */
  async removePhoto(farmId: string, organizationId: string, animalId: string, photoId: string) {
    await this.assertAnimalDeLaFinca(animalId, farmId, organizationId);
    const foto = await this.prisma.animalPhoto.findFirst({ where: { id: photoId, animalId } });
    if (!foto) throw new NotFoundException('Foto no encontrada');
    await this.prisma.animalPhoto.delete({ where: { id: photoId } });
    return { id: photoId };
  }

  /**
   * Ruta en disco de una foto, comprobando antes que:
   *   1. el animal exista y sea de esta finca y organización (cierra el IDOR);
   *   2. ese archivo esté REFERENCIADO por ese animal — ser dueño de un animal
   *      no da derecho a pedir un archivo cualquiera de la carpeta;
   *   3. la ruta quede dentro de uploads (anti traversal, en StorageService).
   */
  async resolvePhotoFile(
    farmId: string,
    organizationId: string,
    animalId: string,
    filename: string,
  ): Promise<string> {
    await this.assertAnimalDeLaFinca(animalId, farmId, organizationId);
    const fotos = await this.prisma.animalPhoto.findMany({
      where: { animalId },
      select: { url: true },
    });
    if (!fotos.some((f) => path.basename(f.url) === filename)) {
      throw new NotFoundException('Foto no encontrada');
    }
    return this.storage.resolveFilePath(SUBDIR_FOTOS, filename);
  }

  /**
   * Cambia la URL guardada (`/uploads/animals/photos/<f>`) por la del endpoint
   * autenticado y aislado por finca. En la base no se toca nada: la reescritura
   * es solo de salida, así que no hace falta migrar las que ya existan.
   */
  private conUrlServida<T extends { url: string }>(farmId: string, animalId: string, foto: T): T {
    const prefijo = `${this.storage.publicPrefix}/${SUBDIR_FOTOS}/`;
    if (!foto.url.startsWith(prefijo)) return foto;
    const archivo = foto.url.slice(prefijo.length);
    return { ...foto, url: `/api/v1/farms/${farmId}/animals/${animalId}/photos/${archivo}` };
  }

  private async assertAnimalDeLaFinca(animalId: string, farmId: string, organizationId: string) {
    const animal = await this.prisma.animal.findFirst({
      where: { id: animalId, farmId, organizationId },
      select: { id: true },
    });
    if (!animal) throw new NotFoundException('Animal not found');
    return animal;
  }

  // ─── Traslados entre potreros ──────────────────────────────────────────────

  /**
   * Mueve uno o muchos animales a un potrero (o los saca de todos, con
   * toPaddockId = null). Todo o nada: si un animal del lote no es de la finca,
   * no se mueve ninguno. El ganadero que traslada 80 novillos necesita saber que
   * quedaron los 80, no 63.
   *
   * Deja tres rastros por animal: el potrero actual en `animals.paddock_id`, la
   * fila de historial en `animal_movements` y el evento TRANSFER en el event
   * store (que ya sabía proyectar `toPaddockId`, ver apply-animal-event.ts).
   *
   * A propósito NO toca `paddocks.status`: ese lo gobiernan las ocupaciones
   * (startOccupation/endOccupation). Que dos mecanismos escriban el mismo campo
   * es la receta para que el potrero quede "ocupado" sin nadie dentro.
   */
  async transfer(
    farmId: string,
    organizationId: string,
    dto: TransferAnimalsDto,
    userId?: string,
  ) {
    await this.assertFarmAccess(farmId, organizationId);

    const toPaddockId = dto.toPaddockId ?? null;
    if (toPaddockId) {
      const destino = await this.prisma.paddock.findFirst({
        where: { id: toPaddockId, farmId, organizationId, isActive: true },
        select: { id: true, name: true },
      });
      if (!destino) throw new NotFoundException('El potrero destino no existe en esta finca');
    }

    const ids = [...new Set(dto.animalIds)];
    const animales = await this.prisma.animal.findMany({
      where: { id: { in: ids }, farmId, organizationId, isActive: true },
      select: { id: true, paddockId: true },
    });
    if (animales.length !== ids.length) {
      const encontrados = new Set(animales.map((a) => a.id));
      const faltan = ids.filter((id) => !encontrados.has(id));
      throw new BadRequestException(
        `Estos animales no están activos en la finca: ${faltan.join(', ')}`,
      );
    }

    const movedAt = dto.movedAt ? new Date(dto.movedAt) : new Date();
    const aMover = animales.filter((a) => a.paddockId !== toPaddockId);
    const yaEstaban = animales.length - aMover.length;

    if (aMover.length === 0) {
      return { moved: 0, alreadyThere: yaEstaban, toPaddockId, movedAt };
    }

    await this.prisma.$transaction(
      async (tx) => {
        for (const animal of aMover) {
          await tx.animalMovement.create({
            data: {
              organizationId,
              animalId: animal.id,
              fromPaddockId: animal.paddockId,
              toPaddockId,
              movedAt,
              reason: dto.reason,
              notes: dto.notes,
              createdById: userId,
            },
          });
          await tx.animal.update({
            where: { id: animal.id },
            data: { paddockId: toPaddockId },
          });
          // Fila por fila y no createMany: animal_events tiene un trigger BEFORE
          // INSERT FOR EACH ROW que encadena sequence + hash leyendo la última
          // fila del animal (ver milk.service, misma razón).
          await tx.animalEvent.create({
            data: {
              organizationId,
              animalId: animal.id,
              eventType: AnimalEventType.TRANSFER,
              eventDate: movedAt,
              data: {
                fromPaddockId: animal.paddockId,
                toPaddockId,
                reason: dto.reason ?? null,
              },
              notes: dto.notes,
              createdById: userId,
            },
          });
        }
      },
      // Un traslado masivo son tres escrituras por cabeza; con 500 animales los
      // 5 s por defecto de Prisma se quedan cortos y aborta a mitad.
      { timeout: 60_000, maxWait: 15_000 },
    );

    return { moved: aMover.length, alreadyThere: yaEstaban, toPaddockId, movedAt };
  }

  /** Historial de traslados de un animal, del más reciente al más viejo. */
  async movements(animalId: string, organizationId: string) {
    await this.findOne(animalId, organizationId);
    return this.prisma.animalMovement.findMany({
      where: { animalId, organizationId },
      orderBy: { movedAt: 'desc' },
      include: {
        fromPaddock: { select: { id: true, name: true } },
        toPaddock: { select: { id: true, name: true } },
      },
    });
  }

  // ─── Salida del hato ───────────────────────────────────────────────────────

  /**
   * Da de baja al animal DEJANDO CONSTANCIA DE POR QUÉ. El borrado blando de
   * antes ponía `isActive = false` y nada más: seis meses después nadie sabía si
   * ese animal se vendió, se murió o se lo robaron, y los inventarios de salida
   * había que reconstruirlos de memoria.
   *
   * Emite el evento del event store que corresponda al motivo (SALE / DEATH),
   * y NOTE para hurto y descarte, que no tienen tipo propio.
   */
  async exit(id: string, organizationId: string, dto: ExitAnimalDto, userId?: string) {
    const animal = await this.prisma.animal.findFirst({
      where: { id, organizationId },
      select: { id: true, isActive: true, paddockId: true },
    });
    if (!animal) throw new NotFoundException('Animal no encontrado');
    if (!animal.isActive) throw new BadRequestException('El animal ya está dado de baja');

    const exitDate = dto.exitDate ? new Date(dto.exitDate) : new Date();
    const eventType =
      dto.reason === AnimalExitReason.SALE
        ? AnimalEventType.SALE
        : dto.reason === AnimalExitReason.DEATH
          ? AnimalEventType.DEATH
          : AnimalEventType.NOTE;

    return this.prisma.$transaction(async (tx) => {
      const actualizado = await tx.animal.update({
        where: { id },
        data: {
          isActive: false,
          exitReason: dto.reason,
          exitDate,
          exitNotes: dto.notes,
          // Sale del hato: deja de ocupar potrero, si no seguiría contando cabezas.
          paddockId: null,
        },
      });
      await tx.animalEvent.create({
        data: {
          organizationId,
          animalId: id,
          eventType,
          eventDate: exitDate,
          data: { exitReason: dto.reason, fromPaddockId: animal.paddockId },
          notes: dto.notes,
          createdById: userId,
        },
      });
      return actualizado;
    });
  }

  // ─── Importación de hato desde archivo ─────────────────────────────────────

  /**
   * Lee un CSV/XLSX de animales y devuelve SIEMPRE un resumen fila por fila.
   * Solo escribe si viene `confirm: true`: importar un hato entero a ciegas y
   * descubrir después que la columna del sexo estaba mal es un desastre que se
   * limpia a mano, animal por animal.
   *
   * Duplicados: la chapeta oficial (SINIGÁN) es única en el país, así que se
   * busca en toda la organización; la particular la pone la finca y se repite
   * legítimamente entre fincas, así que solo se busca dentro de esta.
   */
  async importFromFile(
    farmId: string,
    organizationId: string,
    dto: ImportAnimalsDto,
    userId?: string,
  ) {
    await this.assertFarmAccess(farmId, organizationId);

    const { filas, columnasIgnoradas } = await this.parsearArchivo(dto);
    if (filas.length === 0) {
      throw new BadRequestException('El archivo no trae ninguna fila de datos');
    }
    if (filas.length > MAX_FILAS_IMPORT) {
      throw new BadRequestException(
        `El archivo trae ${filas.length} filas; el máximo por importación es ${MAX_FILAS_IMPORT}`,
      );
    }

    // Chapetas ya existentes (una sola consulta, no una por fila).
    const oficialesArchivo = filas.map((f) => f.officialTag).filter(Boolean) as string[];
    const particularesArchivo = filas.map((f) => f.privateTag).filter(Boolean) as string[];
    const [existentesOficial, existentesParticular, potreros] = await Promise.all([
      oficialesArchivo.length
        ? this.prisma.animal.findMany({
            where: { organizationId, officialTag: { in: oficialesArchivo } },
            select: { officialTag: true },
          })
        : Promise.resolve([]),
      particularesArchivo.length
        ? this.prisma.animal.findMany({
            where: { organizationId, farmId, privateTag: { in: particularesArchivo } },
            select: { privateTag: true },
          })
        : Promise.resolve([]),
      this.prisma.paddock.findMany({
        where: { farmId, organizationId, isActive: true },
        select: { id: true, name: true },
      }),
    ]);
    const yaEnFinca = new Set([
      ...existentesOficial.map((a) => claveChapeta(a.officialTag!)),
      ...existentesParticular.map((a) => claveChapeta(a.privateTag!)),
    ]);
    const potreroPorNombre = new Map(potreros.map((p) => [claveChapeta(p.name), p.id]));

    const vistasEnArchivo = new Set<string>();
    const resumenFilas = filas.map((fila) => {
      const avisos: string[] = [];
      const claves = [fila.officialTag, fila.privateTag]
        .filter(Boolean)
        .map((t) => claveChapeta(t as string));

      let estado: EstadoFilaImport = 'NUEVO';
      let paddockId: string | null = null;

      if (fila.errores.length > 0) {
        estado = 'ERROR';
      } else if (claves.some((c) => yaEnFinca.has(c))) {
        estado = 'DUPLICADO_EN_FINCA';
      } else if (claves.some((c) => vistasEnArchivo.has(c))) {
        estado = 'DUPLICADO_EN_ARCHIVO';
      }

      if (estado === 'NUEVO') {
        claves.forEach((c) => vistasEnArchivo.add(c));
        if (fila.paddockName) {
          paddockId = potreroPorNombre.get(claveChapeta(fila.paddockName)) ?? null;
          if (!paddockId) {
            avisos.push(`No hay ningún potrero llamado "${fila.paddockName}"; entra sin potrero`);
          }
        }
      }

      return {
        linea: fila.linea,
        estado,
        errores: fila.errores,
        avisos,
        paddockId,
        animal: {
          officialTag: fila.officialTag,
          privateTag: fila.privateTag,
          name: fila.name,
          breed: fila.breed,
          sex: fila.sex,
          birthDate: fila.birthDate,
          color: fila.color,
          marks: fila.marks,
          brandMark: fila.brandMark,
          currentWeightKg: fila.currentWeightKg,
          paddockName: fila.paddockName,
        },
      };
    });

    const nuevas = resumenFilas.filter((f) => f.estado === 'NUEVO');
    const resumen = {
      confirmado: false,
      creados: 0,
      total: resumenFilas.length,
      nuevos: nuevas.length,
      duplicadosEnFinca: resumenFilas.filter((f) => f.estado === 'DUPLICADO_EN_FINCA').length,
      duplicadosEnArchivo: resumenFilas.filter((f) => f.estado === 'DUPLICADO_EN_ARCHIVO').length,
      conErrores: resumenFilas.filter((f) => f.estado === 'ERROR').length,
      columnasIgnoradas,
      filas: resumenFilas,
    };

    if (!dto.confirm) return resumen;
    if (nuevas.length === 0) {
      throw new BadRequestException(
        'No hay ninguna fila nueva que importar: todas están repetidas o con errores',
      );
    }

    const movedAt = new Date();
    await this.prisma.$transaction(
      async (tx) => {
        for (const f of nuevas) {
          const a = f.animal;
          const inicial = this.getInitialStatus(a.sex as AnimalSex);
          const creado = await tx.animal.create({
            data: {
              farmId,
              organizationId,
              officialTag: a.officialTag,
              privateTag: a.privateTag,
              name: a.name,
              breed: a.breed,
              sex: a.sex as AnimalSex,
              birthDate: a.birthDate,
              color: a.color,
              marks: a.marks,
              brandMark: a.brandMark,
              currentWeightKg: a.currentWeightKg,
              paddockId: f.paddockId,
              femaleStatus:
                a.sex === AnimalSex.FEMALE ? (inicial as FemaleAnimalStatus) : undefined,
              maleStatus: a.sex === AnimalSex.MALE ? (inicial as MaleAnimalStatus) : undefined,
            },
          });
          await tx.animalEvent.create({
            data: {
              organizationId,
              animalId: creado.id,
              eventType: AnimalEventType.ACQUISITION,
              eventDate: movedAt,
              data: {
                origen: 'IMPORTACION',
                archivo: dto.filename ?? null,
                linea: f.linea,
                pesoKg: a.currentWeightKg ?? null,
              },
              createdById: userId,
            },
          });
          if (f.paddockId) {
            await tx.animalMovement.create({
              data: {
                organizationId,
                animalId: creado.id,
                fromPaddockId: null,
                toPaddockId: f.paddockId,
                movedAt,
                reason: 'Importación de hato',
                createdById: userId,
              },
            });
          }
        }
      },
      { timeout: 120_000, maxWait: 15_000 },
    );

    return { ...resumen, confirmado: true, creados: nuevas.length };
  }

  /** Decide el formato y devuelve las filas ya parseadas. */
  private async parsearArchivo(dto: ImportAnimalsDto) {
    const porNombre = dto.filename?.toLowerCase().endsWith('.xlsx')
      ? ImportFormat.XLSX
      : dto.filename?.toLowerCase().endsWith('.csv')
        ? ImportFormat.CSV
        : undefined;
    const formato = dto.format ?? porNombre ?? ImportFormat.CSV;

    if (formato === ImportFormat.CSV) return parsearCsv(dto.content);

    // XLSX: llega en base64 (con o sin el prefijo data:...;base64,).
    const base64 = dto.content.includes(',') && dto.content.startsWith('data:')
      ? dto.content.slice(dto.content.indexOf(',') + 1)
      : dto.content;
    // Import perezoso: exceljs pesa y solo hace falta si de verdad suben un Excel.
    const ExcelJS = await import('exceljs');
    const libro = new ExcelJS.Workbook();
    try {
      await libro.xlsx.load(Buffer.from(base64, 'base64') as unknown as ArrayBuffer);
    } catch {
      throw new BadRequestException('El archivo no se pudo leer como Excel (.xlsx)');
    }
    const hoja = libro.worksheets[0];
    if (!hoja) throw new BadRequestException('El Excel no tiene ninguna hoja');

    const matriz: string[][] = [];
    hoja.eachRow({ includeEmpty: false }, (fila) => {
      const celdas: string[] = [];
      // `values` de exceljs viene desplazado: la posición 0 no se usa.
      const valores = fila.values as unknown[];
      for (let i = 1; i < valores.length; i++) {
        celdas.push(this.celdaATexto(valores[i]));
      }
      matriz.push(celdas);
    });
    return parsearMatriz(matriz);
  }

  /** Una celda de Excel puede ser fecha, fórmula, texto enriquecido o número. */
  private celdaATexto(valor: unknown): string {
    if (valor === null || valor === undefined) return '';
    if (valor instanceof Date) {
      return `${valor.getUTCFullYear()}-${String(valor.getUTCMonth() + 1).padStart(2, '0')}-${String(
        valor.getUTCDate(),
      ).padStart(2, '0')}`;
    }
    if (typeof valor === 'object') {
      const o = valor as { text?: string; result?: unknown; richText?: Array<{ text: string }> };
      if (Array.isArray(o.richText)) return o.richText.map((t) => t.text).join('');
      if (typeof o.text === 'string') return o.text;
      if (o.result !== undefined) return this.celdaATexto(o.result);
      return '';
    }
    return String(valor);
  }

  /** 'SIN_POTRERO' significa "los que no están en ninguno", no un id inválido. */
  private resolverFiltroPotrero(valor: string): string | null {
    if (valor === SIN_POTRERO) return null;
    if (!RE_UUID.test(valor)) {
      throw new BadRequestException(
        `paddockId debe ser un UUID o "${SIN_POTRERO}"; llegó "${valor}"`,
      );
    }
    return valor;
  }

  // Recalcula el estado del animal según su último evento reproductivo
  async recalculateStatus(animalId: string, organizationId: string) {
    const animal = await this.prisma.animal.findFirst({
      where: { id: animalId, organizationId },
    });
    if (!animal) return;

    const lastEvent = await this.prisma.animalEvent.findFirst({
      where: { animalId },
      orderBy: { eventDate: 'desc' },
    });

    if (!lastEvent || animal.sex !== AnimalSex.FEMALE) return;

    const statusMap: Record<string, FemaleAnimalStatus> = {
      BIRTH: FemaleAnimalStatus.RECIEN_PARIDA,
      INSEMINATION: FemaleAnimalStatus.SERVIDA,
      NATURAL_MATING: FemaleAnimalStatus.SERVIDA,
      PREGNANCY_DIAGNOSIS: FemaleAnimalStatus.PRENADA_CONFIRMADA,
      DRYING: FemaleAnimalStatus.HORRA_SECA,
    };

    const newStatus = statusMap[lastEvent.eventType];
    if (newStatus) {
      await this.prisma.animal.update({
        where: { id: animalId },
        data: { femaleStatus: newStatus },
      });
    }
  }

  private async assertFarmAccess(farmId: string, organizationId: string) {
    const farm = await this.prisma.farm.findFirst({
      where: { id: farmId, organizationId },
    });
    if (!farm) throw new ForbiddenException('Farm not found or access denied');
  }

  private getInitialStatus(sex: AnimalSex): FemaleAnimalStatus | MaleAnimalStatus {
    return sex === AnimalSex.FEMALE
      ? FemaleAnimalStatus.TERNERA
      : MaleAnimalStatus.TERNERO;
  }
}
