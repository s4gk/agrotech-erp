import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { resolveListWindow, buildPageFromWindow } from '../../common/pagination/paginate.util';
import {
  AnimalEventType,
  FemaleAnimalStatus,
  LactationStatus,
  MilkingSessionStatus,
} from '@agrotech/shared';
import { LactationService } from './lactation.service';
import { OpenSessionDto, AddRecordsDto } from './dto/milk.dto';

const DAY_MS = 1000 * 60 * 60 * 24;
function diffDays(from: Date, to: Date): number {
  return Math.floor((to.getTime() - from.getTime()) / DAY_MS);
}
function dayOnly(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

@Injectable()
export class MilkService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly lactations: LactationService,
  ) {}

  // ─── Sesiones de ordeño ────────────────────────────────────────────────────

  async openSession(organizationId: string, dto: OpenSessionDto, createdById?: string) {
    // Validar que la finca pertenezca a la organización (integridad multi-tenant).
    const farm = await this.prisma.farm.findFirst({
      where: { id: dto.farmId, organizationId },
      select: { id: true },
    });
    if (!farm) throw new NotFoundException('Finca no encontrada');

    const sessionDate = dayOnly(new Date(dto.sessionDate));

    // Turno abierto en el teléfono (id del cliente). Si ya subió, es un
    // reintento: se devuelve el mismo.
    if (dto.id) {
      const previo = await this.prisma.milkingSession.findFirst({ where: { id: dto.id, organizationId } });
      if (previo) return previo;
    }

    try {
      return await this.prisma.milkingSession.create({
        data: {
          ...(dto.id ? { id: dto.id } : {}),
          organizationId,
          farmId: dto.farmId,
          sessionDate,
          shift: dto.shift,
          method: dto.method,
          milkerId: dto.milkerId,
          notes: dto.notes,
          startedAt: new Date(),
          status: MilkingSessionStatus.OPEN,
          createdById,
        },
      });
    } catch (e: any) {
      if (e.code === 'P2002') {
        // Sin señal, dos ordeñadores pueden abrir el mismo turno cada uno en
        // su teléfono. Al subir, el segundo NO es un error: se le devuelve el
        // turno que ya existe y la cola reescribe sus litros hacia ese id
        // (ver offline-queue). Desde escritorio (sin id) se sigue avisando.
        if (dto.id) {
          const existente = await this.prisma.milkingSession.findFirst({
            where: { organizationId, farmId: dto.farmId, sessionDate, shift: dto.shift },
          });
          if (existente) return existente;
        }
        throw new BadRequestException('Ya existe una sesión para esa finca, fecha y turno');
      }
      throw e;
    }
  }

  async addRecords(organizationId: string, sessionId: string, dto: AddRecordsDto) {
    const session = await this.prisma.milkingSession.findFirst({
      where: { id: sessionId, organizationId },
    });
    if (!session) throw new NotFoundException('Sesión no encontrada');
    if (session.status !== MilkingSessionStatus.OPEN)
      throw new BadRequestException('La sesión no está abierta');

    // Precargar las lactancias activas de TODOS los animales del payload en una query
    // (evita el N+1 de lactations.getActive dentro del loop).
    const animalIds = [...new Set(dto.records.map((r) => r.animalId))];
    const activeLactations = await this.prisma.lactation.findMany({
      where: { organizationId, animalId: { in: animalIds }, status: LactationStatus.LACTATING },
      orderBy: { calvingDate: 'desc' },
      select: { id: true, animalId: true, calvingDate: true },
    });
    const lactationByAnimal = new Map<string, { id: string; calvingDate: Date }>();
    for (const l of activeLactations) {
      // La más reciente gana (igual que getActive con orderBy calvingDate desc).
      if (!lactationByAnimal.has(l.animalId)) {
        lactationByAnimal.set(l.animalId, { id: l.id, calvingDate: l.calvingDate });
      }
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const out = [];
      for (const r of dto.records) {
        const lactation = lactationByAnimal.get(r.animalId) ?? null;
        const dim = lactation
          ? Math.max(0, diffDays(lactation.calvingDate, session.sessionDate))
          : null;

        const record = await tx.milkYieldRecord.create({
          data: {
            organizationId,
            sessionId,
            animalId: r.animalId,
            lactationId: lactation?.id ?? null,
            milkerId: r.milkerId ?? session.milkerId,
            liters: r.liters,
            dim,
            conductivity: r.conductivity,
            temperatureC: r.temperatureC,
            flagged: r.flagged ?? false,
            discardReason: r.discardReason,
          },
        });

        // NO convertir a createMany: animal_events tiene un trigger BEFORE INSERT
        // FOR EACH ROW que asigna sequence + cadena de hash SHA256 leyendo la última
        // fila del animal. Un createMany (un solo INSERT multi-fila) no haría visibles
        // las filas previas de la MISMA sentencia para el mismo animal, rompiendo la
        // cadena/secuencia. Se mantiene fila por fila para preservar el event store.
        await tx.animalEvent.create({
          data: {
            animalId: r.animalId,
            organizationId,
            eventType: AnimalEventType.MILK_YIELD,
            eventDate: session.sessionDate,
            data: { liters: r.liters, shift: session.shift, dim, sessionId },
          },
        });
        out.push(record);
      }
      return out;
    });

    return { count: created.length, records: created };
  }

  /**
   * Guardado incremental del ordeño: por cada vaca del payload, si ya había un
   * registro en esta sesión lo ACTUALIZA, y si no lo crea.
   *
   * Por qué hace falta además de addRecords: el ordeñador va escribiendo litros
   * vaca por vaca durante 40 minutos, y hasta ahora eso vivía solo en el estado
   * de React. Un bloqueo de pantalla, una recarga o que se acabe la batería y se
   * pierde el ordeño entero. Con esto la pantalla puede persistir cada campo que
   * se escribe, y reescribir el mismo animal no duplica su renglón.
   *
   * Se corrige el registro, no se borra: el evento MILK_YIELD del event store es
   * inmutable (trigger append-only), así que una corrección emite OTRO evento con
   * los litros nuevos. La cadena de hash queda intacta y el historial cuenta la
   * verdad: primero se apuntaron 12, luego se corrigieron a 14.
   */
  async patchRecords(organizationId: string, sessionId: string, dto: AddRecordsDto) {
    const session = await this.prisma.milkingSession.findFirst({
      where: { id: sessionId, organizationId },
    });
    if (!session) throw new NotFoundException('Sesión no encontrada');
    if (session.status !== MilkingSessionStatus.OPEN)
      throw new BadRequestException('La sesión no está abierta');

    const animalIds = [...new Set(dto.records.map((r) => r.animalId))];
    if (animalIds.length !== dto.records.length) {
      throw new BadRequestException(
        'El mismo animal viene repetido en el envío; mande un solo renglón por vaca',
      );
    }

    // Los animales tienen que ser de la organización: sin esta comprobación se
    // podrían colar litros a vacas de otra finca mandando su id a pelo.
    const animalesValidos = await this.prisma.animal.count({
      where: { id: { in: animalIds }, organizationId },
    });
    if (animalesValidos !== animalIds.length) {
      throw new BadRequestException('Alguno de los animales no pertenece a esta organización');
    }

    const [existentes, activeLactations] = await Promise.all([
      this.prisma.milkYieldRecord.findMany({
        where: { sessionId, animalId: { in: animalIds } },
        select: { id: true, animalId: true, liters: true, lactationId: true },
      }),
      this.prisma.lactation.findMany({
        where: { organizationId, animalId: { in: animalIds }, status: LactationStatus.LACTATING },
        orderBy: { calvingDate: 'desc' },
        select: { id: true, animalId: true, calvingDate: true },
      }),
    ]);
    const registroPorAnimal = new Map(existentes.map((r) => [r.animalId, r]));
    const lactationByAnimal = new Map<string, { id: string; calvingDate: Date }>();
    for (const l of activeLactations) {
      if (!lactationByAnimal.has(l.animalId)) {
        lactationByAnimal.set(l.animalId, { id: l.id, calvingDate: l.calvingDate });
      }
    }

    const resultado = await this.prisma.$transaction(
      async (tx) => {
        const out: { animalId: string; recordId: string; accion: 'CREADO' | 'ACTUALIZADO' | 'IGUAL' }[] = [];
        for (const r of dto.records) {
          const lactation = lactationByAnimal.get(r.animalId) ?? null;
          const dim = lactation
            ? Math.max(0, diffDays(lactation.calvingDate, session.sessionDate))
            : null;
          const previo = registroPorAnimal.get(r.animalId);

          if (previo && Number(previo.liters) === r.liters) {
            // Reenvío idéntico: la pantalla reintenta tras un corte de red o el
            // dedo vuelve al mismo campo. No se toca nada ni se emite evento.
            out.push({ animalId: r.animalId, recordId: previo.id, accion: 'IGUAL' });
            continue;
          }

          const datos = {
            milkerId: r.milkerId ?? session.milkerId,
            liters: r.liters,
            dim,
            conductivity: r.conductivity,
            temperatureC: r.temperatureC,
            flagged: r.flagged ?? false,
            discardReason: r.discardReason,
            lactationId: lactation?.id ?? null,
          };

          const record = previo
            ? await tx.milkYieldRecord.update({ where: { id: previo.id }, data: datos })
            : await tx.milkYieldRecord.create({
                data: { organizationId, sessionId, animalId: r.animalId, ...datos },
              });

          await tx.animalEvent.create({
            data: {
              animalId: r.animalId,
              organizationId,
              eventType: AnimalEventType.MILK_YIELD,
              eventDate: session.sessionDate,
              data: {
                liters: r.liters,
                shift: session.shift,
                dim,
                sessionId,
                ...(previo ? { corrigeLitros: Number(previo.liters) } : {}),
              },
            },
          });

          out.push({
            animalId: r.animalId,
            recordId: record.id,
            accion: previo ? 'ACTUALIZADO' : 'CREADO',
          });
        }
        return out;
      },
      { timeout: 60_000, maxWait: 15_000 },
    );

    return {
      created: resultado.filter((r) => r.accion === 'CREADO').length,
      updated: resultado.filter((r) => r.accion === 'ACTUALIZADO').length,
      unchanged: resultado.filter((r) => r.accion === 'IGUAL').length,
      records: resultado,
    };
  }

  /** Cierra la sesión, denormaliza totales y materializa los rollups del día. */
  async closeSession(organizationId: string, sessionId: string) {
    const session = await this.prisma.milkingSession.findFirst({
      where: { id: sessionId, organizationId },
      include: { records: true },
    });
    if (!session) throw new NotFoundException('Sesión no encontrada');

    const totalLiters = session.records.reduce((s, r) => s + Number(r.liters), 0);
    const cowsMilked = new Set(session.records.map((r) => r.animalId)).size;

    await this.prisma.milkingSession.update({
      where: { id: sessionId },
      data: {
        status: MilkingSessionStatus.CLOSED,
        endedAt: new Date(),
        totalLiters,
        cowsMilked,
      },
    });

    await this.rebuildDailyRollups(organizationId, session.farmId, session.sessionDate);

    // Recalcular métricas de las lactancias tocadas
    const lactationIds = [...new Set(session.records.map((r) => r.lactationId).filter(Boolean))] as string[];
    await Promise.all(lactationIds.map((id) => this.lactations.recomputeMetrics(id, organizationId)));

    return { sessionId, totalLiters, cowsMilked, lactationsRecomputed: lactationIds.length };
  }

  /** Reconstruye MilkDailyByAnimal y MilkDailyByFarm para una finca y día concretos. */
  private async rebuildDailyRollups(organizationId: string, farmId: string, day: Date) {
    const dayStart = dayOnly(day);

    const records = await this.prisma.milkYieldRecord.findMany({
      where: { organizationId, session: { farmId, sessionDate: dayStart } },
      select: { animalId: true, lactationId: true, liters: true, dim: true, discardReason: true },
    });

    // Por animal
    const byAnimal = new Map<string, { liters: number; sessions: number; dim: number | null; lactationId: string | null }>();
    for (const r of records) {
      const cur = byAnimal.get(r.animalId) ?? { liters: 0, sessions: 0, dim: r.dim, lactationId: r.lactationId };
      cur.liters += Number(r.liters);
      cur.sessions += 1;
      if (r.dim != null) cur.dim = r.dim;
      if (r.lactationId) cur.lactationId = r.lactationId;
      byAnimal.set(r.animalId, cur);
    }
    for (const [animalId, v] of byAnimal) {
      await this.prisma.milkDailyByAnimal.upsert({
        where: { animalId_day: { animalId, day: dayStart } },
        create: {
          organizationId,
          farmId,
          animalId,
          lactationId: v.lactationId,
          day: dayStart,
          totalLiters: +v.liters.toFixed(2),
          sessionsCount: v.sessions,
          dim: v.dim,
        },
        update: {
          totalLiters: +v.liters.toFixed(2),
          sessionsCount: v.sessions,
          dim: v.dim,
          lactationId: v.lactationId,
        },
      });
    }

    // Por finca
    const totalLiters = records.reduce((s, r) => s + Number(r.liters), 0);
    const cowsMilked = byAnimal.size;
    const cowsDry = await this.prisma.animal.count({
      where: { farmId, organizationId, femaleStatus: FemaleAnimalStatus.HORRA_SECA, isActive: true },
    });
    const avgPerCow = cowsMilked ? +(totalLiters / cowsMilked).toFixed(2) : 0;

    // Calidad de tanque del día (si hay lectura)
    const tank = await this.prisma.bulkTankReading.findFirst({
      where: { organizationId, farmId, readingAt: { gte: dayStart, lt: new Date(dayStart.getTime() + DAY_MS) } },
      orderBy: { readingAt: 'desc' },
    });

    await this.prisma.milkDailyByFarm.upsert({
      where: { farmId_day: { farmId, day: dayStart } },
      create: {
        organizationId,
        farmId,
        day: dayStart,
        totalLiters: +totalLiters.toFixed(2),
        cowsMilked,
        cowsDry,
        avgPerCow,
        tankLiters: tank ? Number(tank.volumeLiters) : null,
        fatPct: tank?.fatPct ?? null,
        proteinPct: tank?.proteinPct ?? null,
        sccThousands: tank?.sccThousands ?? null,
      },
      update: {
        totalLiters: +totalLiters.toFixed(2),
        cowsMilked,
        cowsDry,
        avgPerCow,
        tankLiters: tank ? Number(tank.volumeLiters) : undefined,
        fatPct: tank?.fatPct ?? undefined,
        proteinPct: tank?.proteinPct ?? undefined,
        sccThousands: tank?.sccThousands ?? undefined,
      },
    });
  }

  async listSessions(
    organizationId: string,
    farmId: string,
    from?: string,
    to?: string,
    page?: number,
    limit?: number,
  ) {
    // Sin take previo → fallbackTake = undefined: devuelve todo (comportamiento anterior).
    const w = resolveListWindow({ page, limit });
    const where = {
      organizationId,
      farmId,
      ...(from || to
        ? { sessionDate: { ...(from && { gte: dayOnly(new Date(from)) }), ...(to && { lte: dayOnly(new Date(to)) }) } }
        : {}),
    };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.milkingSession.findMany({
        where,
        orderBy: [{ sessionDate: 'desc' }, { shift: 'asc' }],
        include: { milker: { select: { fullName: true } }, _count: { select: { records: true } } },
        skip: w.skip,
        take: w.take,
      }),
      this.prisma.milkingSession.count({ where }),
    ]);
    return buildPageFromWindow(data, total, w);
  }

  async getSession(organizationId: string, sessionId: string) {
    const session = await this.prisma.milkingSession.findFirst({
      where: { id: sessionId, organizationId },
      include: {
        records: { include: { animal: { select: { name: true, officialTag: true, privateTag: true } } } },
        milker: { select: { fullName: true } },
      },
    });
    if (!session) throw new NotFoundException('Sesión no encontrada');
    return session;
  }

  // ─── Consultas de producción por dimensión ──────────────────────────────────

  async getAnimalHistory(organizationId: string, animalId: string) {
    const daily = await this.prisma.milkDailyByAnimal.findMany({
      where: { organizationId, animalId },
      orderBy: { day: 'asc' },
    });
    // listByAnimal ahora devuelve { data, meta }; extraemos el array para el historial.
    const lactationsPage = await this.lactations.listByAnimal(organizationId, animalId);
    return { daily, lactations: lactationsPage.data };
  }

  /** Producción por finca agregada por período (daily | monthly | annual). */
  async getFarmProduction(
    organizationId: string,
    farmId: string,
    period: 'daily' | 'monthly' | 'annual' = 'daily',
    from?: string,
    to?: string,
  ) {
    const rows = await this.prisma.milkDailyByFarm.findMany({
      where: {
        organizationId,
        farmId,
        ...(from || to
          ? { day: { ...(from && { gte: dayOnly(new Date(from)) }), ...(to && { lte: dayOnly(new Date(to)) }) } }
          : {}),
      },
      orderBy: { day: 'asc' },
    });

    if (period === 'daily') {
      return rows.map((r) => ({
        period: r.day.toISOString().slice(0, 10),
        totalLiters: Number(r.totalLiters),
        cowsMilked: r.cowsMilked,
        cowsDry: r.cowsDry,
        avgPerCow: Number(r.avgPerCow),
      }));
    }

    const keyFn = (d: Date) =>
      period === 'monthly' ? d.toISOString().slice(0, 7) : String(d.getUTCFullYear());
    const buckets = new Map<string, { totalLiters: number; days: number; sumAvg: number }>();
    for (const r of rows) {
      const k = keyFn(r.day);
      const b = buckets.get(k) ?? { totalLiters: 0, days: 0, sumAvg: 0 };
      b.totalLiters += Number(r.totalLiters);
      b.days += 1;
      b.sumAvg += Number(r.avgPerCow);
      buckets.set(k, b);
    }
    return [...buckets.entries()].map(([period, b]) => ({
      period,
      totalLiters: +b.totalLiters.toFixed(2),
      avgDailyLiters: +(b.totalLiters / b.days).toFixed(2),
      avgPerCow: +(b.sumAvg / b.days).toFixed(2),
      days: b.days,
    }));
  }

  /** Producción y eficiencia por ordeñador. */
  async getByMilker(organizationId: string, farmId: string, from?: string, to?: string) {
    const grouped = await this.prisma.milkYieldRecord.groupBy({
      by: ['milkerId'],
      where: {
        organizationId,
        session: {
          farmId,
          ...(from || to
            ? { sessionDate: { ...(from && { gte: dayOnly(new Date(from)) }), ...(to && { lte: dayOnly(new Date(to)) }) } }
            : {}),
        },
      },
      _sum: { liters: true },
      _count: { _all: true },
    });

    const milkerIds = grouped.map((g) => g.milkerId).filter(Boolean) as string[];
    const milkers = await this.prisma.worker.findMany({
      where: { id: { in: milkerIds } },
      select: { id: true, fullName: true },
    });
    const nameOf = new Map(milkers.map((m) => [m.id, m.fullName]));

    return grouped
      .map((g) => ({
        milkerId: g.milkerId,
        milkerName: g.milkerId ? nameOf.get(g.milkerId) ?? 'Desconocido' : 'Sin asignar',
        totalLiters: +(Number(g._sum.liters) || 0).toFixed(2),
        records: g._count._all,
        avgPerRecord: g._count._all ? +(Number(g._sum.liters) / g._count._all).toFixed(2) : 0,
      }))
      .sort((a, b) => b.totalLiters - a.totalLiters);
  }

  /** Producción y calidad por tanque. */
  async getByTank(organizationId: string, farmId: string, from?: string, to?: string) {
    const readings = await this.prisma.bulkTankReading.findMany({
      where: {
        organizationId,
        farmId,
        ...(from || to
          ? { readingAt: { ...(from && { gte: new Date(from) }), ...(to && { lte: new Date(to) }) } }
          : {}),
      },
      orderBy: { readingAt: 'desc' },
      include: { tank: { select: { name: true } } },
    });
    const totalVolume = readings.reduce((s, r) => s + Number(r.volumeLiters), 0);
    return { totalVolume: +totalVolume.toFixed(2), count: readings.length, readings };
  }

  /** Conteo de vacas en lactancia vs secas y DIM promedio. */
  async getLactationStatus(organizationId: string, farmId: string) {
    const animalIds = (
      await this.prisma.animal.findMany({ where: { farmId, organizationId, isActive: true }, select: { id: true } })
    ).map((a) => a.id);

    const lactating = await this.prisma.lactation.findMany({
      where: { organizationId, animalId: { in: animalIds }, status: LactationStatus.LACTATING },
      select: { calvingDate: true },
    });
    const now = new Date();
    const dims = lactating.map((l) => Math.max(0, diffDays(l.calvingDate, now)));
    const avgDim = dims.length ? Math.round(dims.reduce((a, b) => a + b, 0) / dims.length) : 0;

    const dry = await this.prisma.animal.count({
      where: { farmId, organizationId, isActive: true, femaleStatus: FemaleAnimalStatus.HORRA_SECA },
    });

    return { lactating: lactating.length, dry, avgDim };
  }

  /** Producción agrupada por lote de ordeño (membresías activas en lotes MILKING). */
  async getByBatch(organizationId: string, farmId: string, from?: string, to?: string) {
    const memberships = await this.prisma.batchMembership.findMany({
      where: {
        organizationId,
        leftAt: null,
        batch: { farmId, batchType: 'MILKING', status: 'ACTIVE' },
      },
      select: { animalId: true, batch: { select: { id: true, code: true, name: true } } },
    });
    if (!memberships.length) return [];

    const batchOf = new Map<string, { id: string; code: string; name: string | null }>();
    for (const m of memberships) batchOf.set(m.animalId, m.batch);

    const daily = await this.prisma.milkDailyByAnimal.findMany({
      where: {
        organizationId,
        farmId,
        animalId: { in: [...batchOf.keys()] },
        ...(from || to
          ? { day: { ...(from && { gte: dayOnly(new Date(from)) }), ...(to && { lte: dayOnly(new Date(to)) }) } }
          : {}),
      },
      select: { animalId: true, totalLiters: true },
    });

    const agg = new Map<string, { code: string; name: string | null; liters: number; cows: Set<string> }>();
    for (const d of daily) {
      const b = batchOf.get(d.animalId)!;
      const cur = agg.get(b.id) ?? { code: b.code, name: b.name, liters: 0, cows: new Set() };
      cur.liters += Number(d.totalLiters);
      cur.cows.add(d.animalId);
      agg.set(b.id, cur);
    }
    return [...agg.entries()].map(([batchId, v]) => ({
      batchId,
      code: v.code,
      name: v.name,
      totalLiters: +v.liters.toFixed(2),
      cows: v.cows.size,
    }));
  }
}
