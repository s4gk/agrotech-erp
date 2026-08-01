import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { DEFAULT_RULES, QualityRuleSet } from './lib/quality-pricing';

/**
 * Reglas de liquidación de calidad por organización. Si la org no ha configurado
 * las suyas, se usan las reglas por defecto (referencia COP, ajustables).
 */
@Injectable()
export class PricingService {
  constructor(private readonly prisma: PrismaService) {}

  async getRules(organizationId: string): Promise<QualityRuleSet> {
    const row = await this.prisma.milkPricingRule.findUnique({ where: { organizationId } });
    if (!row) return DEFAULT_RULES;
    // Merge superficial sobre los defaults para tolerar payloads parciales
    return { ...DEFAULT_RULES, ...(row.rules as object) } as QualityRuleSet;
  }

  async setRules(organizationId: string, rules: QualityRuleSet): Promise<QualityRuleSet> {
    await this.prisma.milkPricingRule.upsert({
      where: { organizationId },
      create: { organizationId, rules: rules as object },
      update: { rules: rules as object },
    });
    return this.getRules(organizationId);
  }

  /** Indica si la org usa reglas propias o las por defecto. */
  async getRulesInfo(organizationId: string) {
    const row = await this.prisma.milkPricingRule.findUnique({ where: { organizationId } });
    return { custom: !!row, rules: await this.getRules(organizationId) };
  }
}
