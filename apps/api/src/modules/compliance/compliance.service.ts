import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import {
  resolveListWindow,
  buildPageFromWindow,
} from '../../common/pagination/paginate.util';
import { CreateMovementGuideDto } from './dto/compliance.dto';

@Injectable()
export class ComplianceService {
  constructor(private readonly prisma: PrismaService) {}

  // ─── SINIGÁN/SISTRACE export ───
  async sinigan(organizationId: string, params: { farmId?: string; cutoffDate?: string } = {}) {
    const cutoff = params.cutoffDate ? new Date(params.cutoffDate) : new Date();
    const animals = await this.prisma.animal.findMany({
      where: {
        organizationId,
        isActive: true,
        createdAt: { lte: cutoff },
        ...(params.farmId ? { farmId: params.farmId } : {}),
      },
      include: {
        farm: { select: { name: true, municipality: true, department: true } },
      },
      orderBy: { officialTag: 'asc' },
    });

    const org = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: { name: true, taxId: true },
    });

    const rows = animals.map((a) => ({
      chapeta_oficial: a.officialTag ?? '',
      chapeta_particular: a.privateTag ?? '',
      raza: a.breed ?? '',
      sexo: a.sex === 'FEMALE' ? 'H' : 'M',
      fecha_nacimiento: a.birthDate ? a.birthDate.toISOString().slice(0, 10) : '',
      propietario: org?.name ?? '',
      nit: org?.taxId ?? '',
      finca: a.farm?.name ?? '',
      municipio: a.farm?.municipality ?? '',
      departamento: a.farm?.department ?? '',
      color: a.color ?? '',
      marca: a.brandMark ?? '',
    }));

    const headers = Object.keys(rows[0] ?? {}) as Array<keyof (typeof rows)[number]>;
    const csv = [
      headers.join(','),
      ...rows.map((r) =>
        headers
          .map((h) => {
            const v = r[h] ?? '';
            const s = String(v).replace(/"/g, '""');
            return /[,"\n]/.test(s) ? `"${s}"` : s;
          })
          .join(','),
      ),
    ].join('\n');

    return {
      meta: {
        organization: org?.name,
        nit: org?.taxId,
        cutoffDate: cutoff.toISOString().slice(0, 10),
        totalAnimals: rows.length,
        generatedAt: new Date().toISOString(),
      },
      csv,
      rows,
    };
  }

  // ─── Reporte vacunación ICA (aftosa/brucelosis) ───
  async vaccinationReport(
    organizationId: string,
    params: { vaccine?: string; from?: string; to?: string; farmId?: string } = {},
  ) {
    const where: Record<string, unknown> = {
      organizationId,
      eventType: 'VACCINATION',
      ...(params.from || params.to
        ? {
            eventDate: {
              ...(params.from ? { gte: new Date(params.from) } : {}),
              ...(params.to ? { lte: new Date(params.to) } : {}),
            },
          }
        : {}),
    };

    const events = await this.prisma.animalEvent.findMany({
      where,
      include: {
        animal: {
          select: {
            id: true,
            officialTag: true,
            privateTag: true,
            sex: true,
            farmId: true,
            farm: { select: { name: true, municipality: true, department: true } },
          },
        },
      },
      orderBy: { eventDate: 'desc' },
    });

    // Filtros adicionales aplicados en memoria (vacuna y finca)
    const filtered = events.filter((e) => {
      const data = e.data as { vaccine?: string };
      if (params.vaccine && !(data.vaccine ?? '').toLowerCase().includes(params.vaccine.toLowerCase())) {
        return false;
      }
      if (params.farmId && e.animal.farmId !== params.farmId) return false;
      return true;
    });

    const rows = filtered.map((e) => {
      const d = e.data as {
        vaccine?: string;
        lotNumber?: string;
        doseMl?: number;
        route?: string;
        veterinarian?: string;
      };
      return {
        chapeta: e.animal.officialTag ?? e.animal.privateTag ?? '',
        sexo: e.animal.sex === 'FEMALE' ? 'H' : 'M',
        vacuna: d.vaccine ?? '',
        lote_biologico: d.lotNumber ?? '',
        dosis_ml: d.doseMl ?? '',
        via: d.route ?? '',
        fecha: e.eventDate.toISOString().slice(0, 10),
        operario: d.veterinarian ?? '',
        finca: e.animal.farm?.name ?? '',
        municipio: e.animal.farm?.municipality ?? '',
      };
    });

    const headers = Object.keys(rows[0] ?? {}) as Array<keyof (typeof rows)[number]>;
    const csv = [
      headers.join(','),
      ...rows.map((r) =>
        headers
          .map((h) => {
            const v = r[h] ?? '';
            const s = String(v).replace(/"/g, '""');
            return /[,"\n]/.test(s) ? `"${s}"` : s;
          })
          .join(','),
      ),
    ].join('\n');

    return {
      meta: {
        vaccine: params.vaccine ?? null,
        from: params.from ?? null,
        to: params.to ?? null,
        totalRecords: rows.length,
        generatedAt: new Date().toISOString(),
      },
      csv,
      rows,
    };
  }

  // ─── Guías de Movilización GSMI ───
  async createMovementGuide(organizationId: string, dto: CreateMovementGuideDto) {
    return this.prisma.$transaction(async (tx) => {
      const guide = await tx.movementGuide.create({
        data: {
          organizationId,
          originFarmId: dto.originFarmId,
          guideNumber: dto.guideNumber,
          guideDate: new Date(dto.guideDate),
          destinationName: dto.destinationName,
          destinationCity: dto.destinationCity,
          destinationTaxId: dto.destinationTaxId,
          transporter: dto.transporter,
          transporterPlate: dto.transporterPlate,
          motive: dto.motive,
          animalIds: dto.animalIds,
          headCount: dto.headCount,
          status: 'ISSUED',
          notes: dto.notes,
        },
      });
      // Registrar evento TRANSFER en cada animal
      await Promise.all(
        dto.animalIds.map((animalId) =>
          tx.animalEvent.create({
            data: {
              animalId,
              organizationId,
              eventType: 'TRANSFER',
              eventDate: new Date(dto.guideDate),
              data: {
                guideId: guide.id,
                guideNumber: dto.guideNumber,
                destination: dto.destinationName,
              },
              notes: `GSMI ${dto.guideNumber} — destino ${dto.destinationName}`,
            },
          }),
        ),
      );
      return guide;
    });
  }

  async listMovementGuides(
    organizationId: string,
    farmId?: string,
    paginationParams: { page?: number; limit?: number } = {},
  ) {
    const where = {
      organizationId,
      ...(farmId ? { originFarmId: farmId } : {}),
    };
    // Sin page/limit → hasta 100 registros igual que antes; con ellos → paginación real.
    const w = resolveListWindow(paginationParams, 100);
    const [data, total] = await this.prisma.$transaction([
      this.prisma.movementGuide.findMany({
        where,
        orderBy: { guideDate: 'desc' },
        skip: w.skip,
        take: w.take,
      }),
      this.prisma.movementGuide.count({ where }),
    ]);
    return buildPageFromWindow(data, total, w);
  }

  async findMovementGuide(id: string, organizationId: string) {
    const guide = await this.prisma.movementGuide.findFirst({
      where: { id, organizationId },
    });
    if (!guide) throw new NotFoundException('Guía no encontrada');
    // Hidratar animales
    const animals = await this.prisma.animal.findMany({
      where: { id: { in: guide.animalIds }, organizationId },
      select: {
        id: true,
        officialTag: true,
        privateTag: true,
        name: true,
        breed: true,
        sex: true,
        birthDate: true,
      },
    });
    return { ...guide, animals };
  }

  async generateGuideNumber(organizationId: string) {
    const today = new Date();
    const year = today.getFullYear();
    const count = await this.prisma.movementGuide.count({
      where: {
        organizationId,
        guideDate: {
          gte: new Date(year, 0, 1),
          lte: new Date(year, 11, 31, 23, 59, 59),
        },
      },
    });
    const sequential = String(count + 1).padStart(5, '0');
    return { suggested: `GSMI-${year}-${sequential}` };
  }
}
