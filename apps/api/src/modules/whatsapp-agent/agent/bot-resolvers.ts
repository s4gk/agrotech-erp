import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { ResolvedIdentity } from '../dto/agent-intent';

/**
 * Resolutores compartidos por las herramientas: traducen lo que el usuario dice
 * en lenguaje natural (chapetas, nombres de finca) a IDs internos, SIEMPRE
 * acotando al tenant del remitente. Centralizarlos evita duplicar la lógica
 * (y los errores amigables) en cada grupo de herramientas.
 */
@Injectable()
export class BotResolvers {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Chapeta (oficial o particular) o nombre → Animal del tenant. Si el worker
   * tiene finca asignada, acota también por farmId. Devuelve un error legible
   * cuando no hay coincidencia o es ambigua.
   */
  async resolveAnimal(
    tag: string,
    identity: ResolvedIdentity,
  ): Promise<{ id: string; farmId: string; label: string } | { error: string }> {
    const clean = (tag ?? '').trim();
    if (!clean) return { error: 'No indicaste la chapeta del animal.' };

    const where: Prisma.AnimalWhereInput = {
      organizationId: identity.organizationId,
      isActive: true,
      ...(identity.farmId ? { farmId: identity.farmId } : {}),
      OR: [
        { officialTag: { equals: clean, mode: 'insensitive' } },
        { privateTag: { equals: clean, mode: 'insensitive' } },
        { name: { equals: clean, mode: 'insensitive' } },
      ],
    };

    const matches = await this.prisma.animal.findMany({
      where,
      select: { id: true, farmId: true, officialTag: true, privateTag: true, name: true },
      take: 5,
    });

    if (matches.length === 0) {
      return { error: `No encontré ningún animal con la chapeta "${clean}". ¿Me confirmas el número?` };
    }
    if (matches.length > 1) {
      return {
        error: `Hay varios animales que coinciden con "${clean}". Especifica la chapeta completa o el nombre exacto.`,
      };
    }
    const a = matches[0];
    return {
      id: a.id,
      farmId: a.farmId,
      label: a.officialTag ?? a.privateTag ?? a.name ?? clean,
    };
  }

  /**
   * Devuelve un farmId para operaciones que lo requieren. Prioridad:
   *  1. `hint` (nombre o id de finca dicho por el usuario), resuelto en el tenant.
   *  2. La finca del worker, si la tiene.
   *  3. La única finca de la organización, si sólo hay una.
   * Si hay ambigüedad, devuelve un error que lista las fincas disponibles.
   */
  async resolveFarmId(
    identity: ResolvedIdentity,
    hint?: string,
  ): Promise<{ farmId: string } | { error: string }> {
    const farms = await this.prisma.farm.findMany({
      where: { organizationId: identity.organizationId, isActive: true },
      select: { id: true, name: true },
      orderBy: { createdAt: 'asc' },
    });

    if (farms.length === 0) {
      return { error: 'La organización no tiene fincas registradas todavía.' };
    }

    if (hint && hint.trim()) {
      const h = hint.trim().toLowerCase();
      const byId = farms.find((f) => f.id === hint.trim());
      const byName = farms.find((f) => f.name.toLowerCase().includes(h));
      const picked = byId ?? byName;
      if (picked) return { farmId: picked.id };
      return {
        error: `No reconocí la finca "${hint}". Fincas disponibles: ${farms.map((f) => f.name).join(', ')}.`,
      };
    }

    if (identity.farmId) return { farmId: identity.farmId };
    if (farms.length === 1) return { farmId: farms[0].id };

    return {
      error: `¿En qué finca? Tienes varias: ${farms.map((f) => f.name).join(', ')}.`,
    };
  }
}
