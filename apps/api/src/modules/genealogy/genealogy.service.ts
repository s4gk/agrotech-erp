import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

interface AncestorNode {
  id: string;
  sireId: string | null;
  damId: string | null;
  birthTime: number | null;
}

export interface PedigreeNode {
  id: string | null;
  name: string | null;
  officialTag: string | null;
  privateTag: string | null;
  sex: string | null;
  breed: string | null;
  birthDate: string | null;
  sire: PedigreeNode | null;
  dam: PedigreeNode | null;
}

@Injectable()
export class GenealogyService {
  constructor(private readonly prisma: PrismaService) {}

  /** Árbol genealógico hasta `generations` niveles (default 4). */
  async pedigree(organizationId: string, animalId: string, generations = 4) {
    const root = await this.prisma.animal.findFirst({
      where: { id: animalId, organizationId },
      select: this.nodeSelect(),
    });
    if (!root) throw new NotFoundException('Animal no encontrado');

    const tree = await this.buildNode(organizationId, animalId, generations);
    const inbreeding = await this.inbreedingCoefficient(organizationId, animalId);

    return { tree, inbreeding };
  }

  private nodeSelect() {
    return {
      id: true,
      name: true,
      officialTag: true,
      privateTag: true,
      sex: true,
      breed: true,
      birthDate: true,
      sireId: true,
      damId: true,
    } as const;
  }

  private async buildNode(
    organizationId: string,
    animalId: string | null,
    depth: number,
  ): Promise<PedigreeNode | null> {
    if (!animalId || depth < 0) return null;
    const a = await this.prisma.animal.findFirst({
      where: { id: animalId, organizationId },
      select: this.nodeSelect(),
    });
    if (!a) return null;

    const [sire, dam] =
      depth > 0
        ? await Promise.all([
            this.buildNode(organizationId, a.sireId, depth - 1),
            this.buildNode(organizationId, a.damId, depth - 1),
          ])
        : [null, null];

    return {
      id: a.id,
      name: a.name,
      officialTag: a.officialTag,
      privateTag: a.privateTag,
      sex: a.sex,
      breed: a.breed,
      birthDate: a.birthDate ? a.birthDate.toISOString().slice(0, 10) : null,
      sire,
      dam,
    };
  }

  /**
   * Coeficiente de consanguinidad de Wright: F_X = f(padre, madre),
   * donde f es el coeficiente de coascendencia, calculado de forma recursiva:
   *   f(A,A) = 0.5 · (1 + F_A)
   *   f(A,B) = 0.5 · (f(padre_A, B) + f(madre_A, B))   [expandiendo el más joven]
   * Se cargan los ancestros hasta `maxDepth` generaciones.
   */
  async inbreedingCoefficient(organizationId: string, animalId: string, maxDepth = 10) {
    const animal = await this.prisma.animal.findFirst({
      where: { id: animalId, organizationId },
      select: { id: true, sireId: true, damId: true },
    });
    if (!animal) throw new NotFoundException('Animal no encontrado');
    if (!animal.sireId || !animal.damId) {
      return { coefficient: 0, percent: 0, ancestorsLoaded: 0, complete: !!(animal.sireId && animal.damId) };
    }

    const map = await this.loadAncestors(organizationId, [animal.sireId, animal.damId], maxDepth);
    const memo = new Map<string, number>();
    const fMemo = new Map<string, number>();

    const inbreedOf = (id: string): number => {
      const node = map.get(id);
      if (!node || !node.sireId || !node.damId) return 0;
      if (fMemo.has(id)) return fMemo.get(id)!;
      fMemo.set(id, 0); // guarda contra recursión antes de resolver
      const f = kinship(node.sireId, node.damId);
      fMemo.set(id, f);
      return f;
    };

    const kinship = (a: string | null, b: string | null): number => {
      if (!a || !b) return 0;
      const key = a < b ? `${a}|${b}` : `${b}|${a}`;
      if (memo.has(key)) return memo.get(key)!;

      let result: number;
      if (a === b) {
        result = 0.5 * (1 + inbreedOf(a));
      } else {
        const na = map.get(a);
        const nb = map.get(b);
        // expandir el más joven (nacido después); si falta fecha, expandir A
        let younger = a;
        let other = b;
        let yNode = na;
        if (na?.birthTime != null && nb?.birthTime != null && nb.birthTime > na.birthTime) {
          younger = b;
          other = a;
          yNode = nb;
        }
        if (!yNode || (!yNode.sireId && !yNode.damId)) {
          result = 0;
        } else {
          result =
            0.5 *
            ((yNode.sireId ? kinship(yNode.sireId, other) : 0) +
              (yNode.damId ? kinship(yNode.damId, other) : 0));
        }
      }
      memo.set(key, result);
      return result;
    };

    const coefficient = kinship(animal.sireId, animal.damId);
    return {
      coefficient: +coefficient.toFixed(6),
      percent: +(coefficient * 100).toFixed(2),
      ancestorsLoaded: map.size,
      complete: true,
    };
  }

  private async loadAncestors(
    organizationId: string,
    seedIds: string[],
    maxDepth: number,
  ): Promise<Map<string, AncestorNode>> {
    const map = new Map<string, AncestorNode>();
    let frontier = seedIds.filter(Boolean) as string[];
    let depth = 0;
    while (frontier.length && depth <= maxDepth) {
      const toFetch = frontier.filter((id) => !map.has(id));
      if (!toFetch.length) break;
      const rows = await this.prisma.animal.findMany({
        where: { id: { in: toFetch }, organizationId },
        select: { id: true, sireId: true, damId: true, birthDate: true },
      });
      const next: string[] = [];
      for (const r of rows) {
        map.set(r.id, {
          id: r.id,
          sireId: r.sireId,
          damId: r.damId,
          birthTime: r.birthDate ? r.birthDate.getTime() : null,
        });
        if (r.sireId) next.push(r.sireId);
        if (r.damId) next.push(r.damId);
      }
      frontier = next;
      depth++;
    }
    return map;
  }
}
