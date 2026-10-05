import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { CreateInventoryCountDto } from '../dto/inventory-count.dto';

const unicos = (xs: string[] | undefined) => [...new Set(xs ?? [])];

/**
 * Conteos de inventario con el lector RFID.
 *
 * El conteo se hace en el potrero, casi siempre sin señal, y sube después por
 * la cola del teléfono. Por eso:
 *  - se acepta el id del cliente y un reintento devuelve lo ya guardado
 *    (además del IdempotencyInterceptor global, que puede no estar disponible);
 *  - se guarda lo que el teléfono calculó, no se recalcula: lo esperado de
 *    hoy en el servidor puede no ser lo que el vaquero tenía descargado;
 *  - los ids que no son de la organización se descartan en silencio en vez
 *    de rechazar todo el conteo: un animal dado de baja entre tanto no debe
 *    dejar el conteo atascado en «falló» para siempre, y un id ajeno no se
 *    guarda nunca.
 */
@Injectable()
export class RfidInventoryService {
  constructor(private readonly prisma: PrismaService) {}

  async create(organizationId: string, dto: CreateInventoryCountDto, userId?: string) {
    if (dto.id) {
      const previo = await this.prisma.rfidInventoryCount.findFirst({ where: { id: dto.id, organizationId } });
      if (previo) return previo;
    }

    if (!!dto.paddockId === !!dto.batchId) {
      throw new BadRequestException('Indique el potrero o el lote contado (uno de los dos)');
    }
    const inicio = new Date(dto.startedAt);
    const fin = new Date(dto.finishedAt);
    if (fin < inicio) throw new BadRequestException('El conteo termina antes de empezar');

    const farm = await this.prisma.farm.findFirst({ where: { id: dto.farmId, organizationId }, select: { id: true } });
    if (!farm) throw new NotFoundException('Finca no encontrada');
    if (dto.paddockId) {
      const p = await this.prisma.paddock.findFirst({
        where: { id: dto.paddockId, organizationId, farmId: dto.farmId },
        select: { id: true },
      });
      if (!p) throw new NotFoundException('Potrero no encontrado en esa finca');
    }
    if (dto.batchId) {
      const b = await this.prisma.animalBatch.findFirst({
        where: { id: dto.batchId, organizationId, farmId: dto.farmId },
        select: { id: true },
      });
      if (!b) throw new NotFoundException('Lote no encontrado en esa finca');
    }

    const listas = {
      present: unicos(dto.presentAnimalIds),
      missing: unicos(dto.missingAnimalIds),
      extra: unicos(dto.extraAnimalIds),
      manual: unicos(dto.manualAnimalIds),
    };
    const todos = unicos([...listas.present, ...listas.missing, ...listas.extra, ...listas.manual]);
    const propios = todos.length
      ? new Set(
          (
            await this.prisma.animal.findMany({
              where: { id: { in: todos }, organizationId },
              select: { id: true },
            })
          ).map((a) => a.id),
        )
      : new Set<string>();
    const solo = (xs: string[]) => xs.filter((id) => propios.has(id));

    const data = {
      ...(dto.id ? { id: dto.id } : {}),
      organizationId,
      farmId: dto.farmId,
      paddockId: dto.paddockId ?? null,
      batchId: dto.batchId ?? null,
      expectedCount: dto.expectedCount,
      presentAnimalIds: solo(listas.present),
      missingAnimalIds: solo(listas.missing),
      extraAnimalIds: solo(listas.extra),
      manualAnimalIds: solo(listas.manual),
      unknownEpcs: unicos(dto.unknownEpcs),
      startedAt: inicio,
      finishedAt: fin,
      countedById: userId ?? null,
      notes: dto.notes ?? null,
    };

    try {
      return await this.prisma.rfidInventoryCount.create({ data });
    } catch (e: unknown) {
      // Dos copias del mismo reintento que llegaron a la vez: la segunda
      // choca con la llave primaria y devuelve la primera.
      if (dto.id && (e as { code?: string })?.code === 'P2002') {
        const existente = await this.prisma.rfidInventoryCount.findFirst({ where: { id: dto.id, organizationId } });
        if (existente) return existente;
      }
      throw e;
    }
  }

  /** Últimos conteos de la finca (para revisar desde la oficina). */
  list(organizationId: string, farmId: string, limit = 20) {
    return this.prisma.rfidInventoryCount.findMany({
      where: { organizationId, farmId },
      orderBy: { finishedAt: 'desc' },
      take: Math.min(Math.max(limit, 1), 100),
      include: { paddock: { select: { id: true, name: true } }, batch: { select: { id: true, code: true, name: true } } },
    });
  }
}
