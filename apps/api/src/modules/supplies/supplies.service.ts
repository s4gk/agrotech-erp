import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { Prisma, SupplyTransactionType } from '@prisma/client';
import { promises as fs } from 'fs';
import * as path from 'path';
import { PrismaService } from '../../prisma/prisma.service';
import { StorageService } from '../../common/storage/storage.service';
import {
  SAFETY_TAKE,
  resolveListWindow,
  buildPageFromWindow,
} from '../../common/pagination/paginate.util';
import {
  CreateSupplyDto,
  UpdateSupplyDto,
  CreateTransactionDto,
} from './dto/supply.dto';

@Injectable()
export class SuppliesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  private static readonly IMG_DIR = 'supplies';

  /** Reescribe /uploads/supplies/<f> → endpoint autenticado y aislado por tenant. */
  private withImage<T extends { id: string; imageUrl?: string | null }>(s: T): T {
    const prefix = `${this.storage.publicPrefix}/${SuppliesService.IMG_DIR}/`;
    if (!s.imageUrl || !s.imageUrl.startsWith(prefix)) return s;
    const file = s.imageUrl.slice(prefix.length);
    return { ...s, imageUrl: `/api/v1/supplies/${s.id}/image/${file}` };
  }

  async setImage(id: string, organizationId: string, dataUrl: string) {
    const supply = await this.findOne(id, organizationId);
    const url = await this.storage.saveDataUrl(dataUrl, SuppliesService.IMG_DIR);
    const updated = await this.prisma.supply.update({ where: { id }, data: { imageUrl: url } });
    await this.discardFile(supply.imageUrl, url);
    return this.withImage(updated);
  }

  async removeImage(id: string, organizationId: string) {
    const supply = await this.findOne(id, organizationId);
    const updated = await this.prisma.supply.update({ where: { id }, data: { imageUrl: null } });
    await this.discardFile(supply.imageUrl, null);
    return this.withImage(updated);
  }

  /** Borra el archivo anterior (mejor esfuerzo: un huérfano no debe romper la petición). */
  private async discardFile(old: string | null, keep: string | null) {
    if (!old || old === keep) return;
    try {
      await fs.unlink(this.storage.resolveFilePath(SuppliesService.IMG_DIR, path.basename(old)));
    } catch {
      /* ya no existe o no se pudo borrar */
    }
  }

  /** Ruta en disco de la foto, solo si pertenece a la organización y es la vigente. */
  async resolveImage(id: string, organizationId: string, filename: string): Promise<string> {
    const supply = await this.prisma.supply.findFirst({
      where: { id, organizationId },
      select: { imageUrl: true },
    });
    if (!supply?.imageUrl || path.basename(supply.imageUrl) !== filename) {
      throw new NotFoundException('Archivo no encontrado');
    }
    return this.storage.resolveFilePath(SuppliesService.IMG_DIR, filename);
  }

  async list(
    organizationId: string,
    params: { category?: string; lowStock?: boolean; page?: number; limit?: number } = {},
  ) {
    const where: Prisma.SupplyWhereInput = {
      organizationId,
      isActive: true,
      ...(params.category ? { category: params.category as Prisma.EnumSupplyCategoryFilter } : {}),
    };

    // Sobre uniforme { data, meta }. Sin page/limit → mismo comportamiento previo
    // (hasta SAFETY_TAKE en una página); con ellos → paginación real.
    const w = resolveListWindow(params, SAFETY_TAKE);
    let [data, total] = await this.prisma.$transaction([
      this.prisma.supply.findMany({ where, orderBy: { name: 'asc' }, skip: w.skip, take: w.take }),
      this.prisma.supply.count({ where }),
    ]);

    // Filtro lowStock se aplica en memoria (no cambia la consulta base).
    if (params.lowStock) {
      data = data.filter((s) => Number(s.currentStock) <= Number(s.minStock));
    }
    return buildPageFromWindow(data.map((s) => this.withImage(s)), total, w);
  }

  /** Detalle para la API: igual que findOne pero con la URL de la foto reescrita. */
  async detail(id: string, organizationId: string) {
    return this.withImage(await this.findOne(id, organizationId));
  }

  async findOne(id: string, organizationId: string) {
    const supply = await this.prisma.supply.findFirst({
      where: { id, organizationId, isActive: true },
      include: {
        transactions: { orderBy: { txDate: 'desc' }, take: 30 },
      },
    });
    if (!supply) throw new NotFoundException('Insumo no encontrado');
    return supply;
  }

  async create(organizationId: string, dto: CreateSupplyDto) {
    // Validar que la finca pertenezca a la organización (integridad multi-tenant).
    if (dto.farmId) {
      const farm = await this.prisma.farm.findFirst({
        where: { id: dto.farmId, organizationId },
        select: { id: true },
      });
      if (!farm) throw new NotFoundException('Finca no encontrada');
    }
    const created = await this.prisma.supply.create({
      data: {
        organizationId,
        farmId: dto.farmId,
        name: dto.name,
        category: dto.category ?? 'OTHER',
        unit: dto.unit ?? 'UN',
        currentStock: dto.currentStock ?? 0,
        minStock: dto.minStock ?? 0,
        unitPrice: dto.unitPrice,
        expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : undefined,
        supplierLot: dto.supplierLot,
        notes: dto.notes,
      },
    });
    return this.withImage(created);
  }

  async update(id: string, organizationId: string, dto: UpdateSupplyDto) {
    await this.findOne(id, organizationId);
    const updated = await this.prisma.supply.update({
      where: { id },
      data: {
        ...dto,
        expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : undefined,
      },
    });
    return this.withImage(updated);
  }

  async remove(id: string, organizationId: string) {
    await this.findOne(id, organizationId);
    return this.prisma.supply.update({
      where: { id },
      data: { isActive: false },
    });
  }

  async addTransaction(organizationId: string, dto: CreateTransactionDto) {
    return this.prisma.$transaction(async (tx) => {
      if (dto.type === SupplyTransactionType.IN) {
        // Entrada: incremento atómico (también valida existencia vía count).
        const updated = await tx.supply.updateMany({
          where: { id: dto.supplyId, organizationId, isActive: true },
          data: { currentStock: { increment: dto.quantity } },
        });
        if (updated.count !== 1) {
          throw new NotFoundException('Insumo no encontrado');
        }
      } else {
        // Salida: decremento atómico condicionado a stock suficiente.
        const updated = await tx.supply.updateMany({
          where: {
            id: dto.supplyId,
            organizationId,
            isActive: true,
            currentStock: { gte: dto.quantity },
          },
          data: { currentStock: { decrement: dto.quantity } },
        });
        if (updated.count !== 1) {
          // Distinguir "no existe" de "stock insuficiente".
          const exists = await tx.supply.findFirst({
            where: { id: dto.supplyId, organizationId, isActive: true },
            select: { id: true },
          });
          if (!exists) throw new NotFoundException('Insumo no encontrado');
          throw new BadRequestException('Stock insuficiente');
        }
      }

      return tx.supplyTransaction.create({
        data: {
          organizationId,
          supplyId: dto.supplyId,
          type: dto.type,
          quantity: dto.quantity,
          unitPrice: dto.unitPrice,
          reason: dto.reason,
          reference: dto.reference,
          txDate: new Date(dto.txDate),
        },
      });
    });
  }

  async summary(organizationId: string) {
    const all = await this.prisma.supply.findMany({
      where: { organizationId, isActive: true },
    });
    const lowStock = all.filter(
      (s) => Number(s.currentStock) <= Number(s.minStock) && Number(s.minStock) > 0,
    );
    const now = new Date();
    const expiringSoon = all.filter((s) => {
      if (!s.expiresAt) return false;
      const days = (s.expiresAt.getTime() - now.getTime()) / 86_400_000;
      return days >= 0 && days <= 30;
    });
    const valueByCategory: Record<string, number> = {};
    for (const s of all) {
      const v = Number(s.currentStock) * Number(s.unitPrice ?? 0);
      valueByCategory[s.category] = (valueByCategory[s.category] ?? 0) + v;
    }
    return {
      totalSupplies: all.length,
      lowStockCount: lowStock.length,
      expiringSoonCount: expiringSoon.length,
      lowStock: lowStock.map((s) => ({
        id: s.id,
        name: s.name,
        unit: s.unit,
        currentStock: Number(s.currentStock),
        minStock: Number(s.minStock),
      })),
      expiringSoon: expiringSoon.map((s) => ({
        id: s.id,
        name: s.name,
        expiresAt: s.expiresAt,
      })),
      valueByCategory,
      totalValue: Object.values(valueByCategory).reduce((a, b) => a + b, 0),
    };
  }
}
