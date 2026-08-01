import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  SAFETY_TAKE,
  resolveListWindow,
  buildPageFromWindow,
} from '../../common/pagination/paginate.util';
import {
  CreateFeedIngredientDto,
  UpdateFeedIngredientDto,
  BalanceRationDto,
} from './dto/nutrition.dto';
import { CATEGORY_REQUIREMENTS, requirementCatalog, type NutrientRequirement } from './requirements';
import { balanceRation, type BalancerIngredient } from './ration-balancer';

@Injectable()
export class NutritionService {
  constructor(private readonly prisma: PrismaService) {}

  async listIngredients(organizationId: string, farmId?: string, page?: number, limit?: number) {
    const where: Prisma.FeedIngredientWhereInput = { organizationId, isActive: true };
    if (farmId) where.OR = [{ farmId }, { farmId: null }];
    // Sobre uniforme { data, meta }. Sin page/limit → mismo comportamiento previo
    // (hasta SAFETY_TAKE en una página); con ellos → paginación real.
    const w = resolveListWindow({ page, limit }, SAFETY_TAKE);
    const [data, total] = await this.prisma.$transaction([
      this.prisma.feedIngredient.findMany({ where, orderBy: { name: 'asc' }, skip: w.skip, take: w.take }),
      this.prisma.feedIngredient.count({ where }),
    ]);
    return buildPageFromWindow(data, total, w);
  }

  async createIngredient(organizationId: string, dto: CreateFeedIngredientDto) {
    // Validar pertenencia de la finca a la organización (integridad multi-tenant).
    if (dto.farmId) {
      const farm = await this.prisma.farm.findFirst({
        where: { id: dto.farmId, organizationId },
        select: { id: true },
      });
      if (!farm) throw new NotFoundException('Finca no encontrada');
    }
    return this.prisma.feedIngredient.create({
      data: {
        organizationId,
        farmId: dto.farmId,
        name: dto.name,
        dryMatterPct: dto.dryMatterPct,
        tdnPct: dto.tdnPct,
        crudeProteinPct: dto.crudeProteinPct,
        calciumPct: dto.calciumPct,
        phosphorusPct: dto.phosphorusPct,
        costPerKg: dto.costPerKg,
        maxInclusionPct: dto.maxInclusionPct,
        notes: dto.notes,
      },
    });
  }

  async updateIngredient(id: string, organizationId: string, dto: UpdateFeedIngredientDto) {
    const found = await this.prisma.feedIngredient.findFirst({ where: { id, organizationId, isActive: true } });
    if (!found) throw new NotFoundException('Ingrediente no encontrado');
    return this.prisma.feedIngredient.update({ where: { id }, data: { ...dto } });
  }

  async removeIngredient(id: string, organizationId: string) {
    const found = await this.prisma.feedIngredient.findFirst({ where: { id, organizationId, isActive: true } });
    if (!found) throw new NotFoundException('Ingrediente no encontrado');
    return this.prisma.feedIngredient.update({ where: { id }, data: { isActive: false } });
  }

  requirements() {
    return requirementCatalog();
  }

  async balance(organizationId: string, dto: BalanceRationDto) {
    let req: NutrientRequirement;
    const preset = dto.category ? CATEGORY_REQUIREMENTS[dto.category] : undefined;
    if (preset) {
      req = {
        dmiKg: dto.dmiKg ?? preset.req.dmiKg,
        minTdnPct: dto.minTdnPct ?? preset.req.minTdnPct,
        minCpPct: dto.minCpPct ?? preset.req.minCpPct,
      };
    } else if (dto.dmiKg != null && dto.minTdnPct != null && dto.minCpPct != null) {
      req = { dmiKg: dto.dmiKg, minTdnPct: dto.minTdnPct, minCpPct: dto.minCpPct };
    } else {
      throw new BadRequestException(
        'Indica una categoría válida o los requerimientos completos (dmiKg, minTdnPct, minCpPct).',
      );
    }

    const where: Prisma.FeedIngredientWhereInput = { organizationId, isActive: true };
    if (dto.ingredientIds?.length) {
      where.id = { in: dto.ingredientIds };
    } else if (dto.farmId) {
      where.OR = [{ farmId: dto.farmId }, { farmId: null }];
    }
    const rows = await this.prisma.feedIngredient.findMany({ where });

    const ingredients: BalancerIngredient[] = rows.map((r) => ({
      id: r.id,
      name: r.name,
      dryMatterPct: Number(r.dryMatterPct),
      tdnPct: Number(r.tdnPct),
      crudeProteinPct: Number(r.crudeProteinPct),
      calciumPct: r.calciumPct != null ? Number(r.calciumPct) : null,
      phosphorusPct: r.phosphorusPct != null ? Number(r.phosphorusPct) : null,
      costPerKg: Number(r.costPerKg),
      maxInclusionPct: r.maxInclusionPct != null ? Number(r.maxInclusionPct) : null,
    }));

    return balanceRation(req, ingredients);
  }
}
