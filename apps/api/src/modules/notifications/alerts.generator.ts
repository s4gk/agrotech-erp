import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { NotificationSeverity, NotificationType } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from './notifications.service';
import { EmailService } from '../email/email.service';

const DAY_MS = 24 * 60 * 60 * 1000;

function daysFromNow(d: Date): number {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(d);
  target.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - today.getTime()) / DAY_MS);
}

function addDays(d: Date, days: number): Date {
  const out = new Date(d);
  out.setDate(out.getDate() + days);
  return out;
}

@Injectable()
export class AlertsGenerator {
  private readonly logger = new Logger(AlertsGenerator.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly email: EmailService,
  ) {}

  /** Corre todos los días a las 06:00 hora del servidor. */
  @Cron(CronExpression.EVERY_DAY_AT_6AM, { name: 'alerts-daily' })
  async runDaily() {
    this.logger.log('Ejecutando generador de alertas diario');
    const orgs = await this.prisma.organization.findMany({ select: { id: true } });
    for (const org of orgs) {
      try {
        await this.generateForOrganization(org.id);
      } catch (err) {
        this.logger.error(`Falló alertas org ${org.id}: ${(err as Error).message}`);
      }
    }
  }

  async generateForOrganization(organizationId: string) {
    const created: Array<{ type: NotificationType; key: string }> = [];

    // 1) Retiros activos (carencia leche/carne en curso o terminando pronto)
    const animalsWithWithholdings = await this.prisma.animal.findMany({
      where: {
        organizationId,
        isActive: true,
        OR: [
          { milkWithholdUntil: { gte: new Date() } },
          { meatWithholdUntil: { gte: new Date() } },
        ],
      },
      select: {
        id: true,
        farmId: true,
        officialTag: true,
        privateTag: true,
        name: true,
        milkWithholdUntil: true,
        meatWithholdUntil: true,
      },
    });

    for (const animal of animalsWithWithholdings) {
      const tag = animal.officialTag ?? animal.privateTag ?? animal.name ?? animal.id.slice(0, 8);
      for (const kind of ['milk', 'meat'] as const) {
        const until = kind === 'milk' ? animal.milkWithholdUntil : animal.meatWithholdUntil;
        if (!until) continue;
        const days = daysFromNow(until);
        const ymd = until.toISOString().slice(0, 10);

        if (days >= 0 && days <= 3) {
          const kindLabel = kind === 'milk' ? 'leche' : 'carne';
          await this.notifications.upsert({
            organizationId,
            type: NotificationType.WITHHOLD_ENDING,
            severity: days === 0 ? NotificationSeverity.WARNING : NotificationSeverity.INFO,
            title: `Fin de retiro ${kindLabel} próximo`,
            message:
              days === 0
                ? `${tag}: termina el retiro de ${kindLabel} hoy.`
                : `${tag}: termina el retiro de ${kindLabel} en ${days} día${days === 1 ? '' : 's'}.`,
            link: `/farms/${animal.farmId}/animals/${animal.id}`,
            animalId: animal.id,
            farmId: animal.farmId,
            dedupeKey: `withhold-end:${kind}:${animal.id}:${ymd}`,
          });
          created.push({ type: NotificationType.WITHHOLD_ENDING, key: `withhold-end:${kind}:${animal.id}:${ymd}` });
        } else if (days > 3) {
          await this.notifications.upsert({
            organizationId,
            type: NotificationType.WITHHOLD_ACTIVE,
            severity: NotificationSeverity.INFO,
            title: `Retiro ${kind === 'milk' ? 'leche' : 'carne'} activo`,
            message: `${tag}: retiro activo hasta ${ymd}.`,
            link: `/farms/${animal.farmId}/animals/${animal.id}`,
            animalId: animal.id,
            farmId: animal.farmId,
            dedupeKey: `withhold-active:${kind}:${animal.id}:${ymd}`,
          });
        }
      }
    }

    // 2) Diagnóstico de gestación pendiente: hembras con INSEMINATION o NATURAL_MATING hace >= 55 días sin PREGNANCY_DIAGNOSIS posterior
    const todayMinus55 = addDays(new Date(), -55);
    const recentServices = await this.prisma.animalEvent.findMany({
      where: {
        organizationId,
        eventType: { in: ['INSEMINATION', 'NATURAL_MATING'] },
        eventDate: { lte: todayMinus55 },
      },
      orderBy: { eventDate: 'desc' },
      include: {
        animal: {
          select: {
            id: true,
            farmId: true,
            officialTag: true,
            privateTag: true,
            name: true,
            femaleStatus: true,
            isActive: true,
          },
        },
      },
    });

    // Precargar de una sola vez los diagnósticos y partos de TODAS las hembras con
    // servicio reciente (antes era 2 findFirst por animal dentro del loop → N+1).
    // Resolvemos en memoria con un Map: por animal guardamos la fecha más reciente de
    // PREGNANCY_DIAGNOSIS y de BIRTH; basta comparar contra la fecha del servicio.
    const serviceAnimalIds = [...new Set(recentServices.map((s) => s.animalId))];
    const outcomeEvents = serviceAnimalIds.length
      ? await this.prisma.animalEvent.findMany({
          where: {
            organizationId,
            animalId: { in: serviceAnimalIds },
            eventType: { in: ['PREGNANCY_DIAGNOSIS', 'BIRTH'] },
          },
          select: { animalId: true, eventType: true, eventDate: true },
        })
      : [];
    const lastDiagByAnimal = new Map<string, Date>();
    const lastBirthByAnimal = new Map<string, Date>();
    for (const ev of outcomeEvents) {
      const target = ev.eventType === 'PREGNANCY_DIAGNOSIS' ? lastDiagByAnimal : lastBirthByAnimal;
      const cur = target.get(ev.animalId);
      if (!cur || ev.eventDate > cur) target.set(ev.animalId, ev.eventDate);
    }

    const seenAnimals = new Set<string>();
    for (const service of recentServices) {
      if (seenAnimals.has(service.animalId)) continue;
      seenAnimals.add(service.animalId);
      if (!service.animal.isActive) continue;
      // Si ya tiene un PREGNANCY_DIAGNOSIS posterior, saltarse
      const lastDiag = lastDiagByAnimal.get(service.animalId);
      if (lastDiag && lastDiag > service.eventDate) continue;
      // Si ya parió después del servicio, saltarse
      const lastBirth = lastBirthByAnimal.get(service.animalId);
      if (lastBirth && lastBirth > service.eventDate) continue;

      const tag =
        service.animal.officialTag ??
        service.animal.privateTag ??
        service.animal.name ??
        service.animal.id.slice(0, 8);
      const daysSince = Math.abs(daysFromNow(service.eventDate));
      await this.notifications.upsert({
        organizationId,
        type: NotificationType.PREGNANCY_DIAGNOSIS_DUE,
        severity: daysSince > 90 ? NotificationSeverity.WARNING : NotificationSeverity.INFO,
        title: 'Diagnóstico de gestación pendiente',
        message: `${tag}: servicio hace ${daysSince} días sin diagnóstico.`,
        link: `/farms/${service.animal.farmId}/animals/${service.animal.id}`,
        animalId: service.animal.id,
        farmId: service.animal.farmId,
        dedupeKey: `pregdiag:${service.animal.id}:${service.id}`,
      });
      created.push({
        type: NotificationType.PREGNANCY_DIAGNOSIS_DUE,
        key: `pregdiag:${service.animal.id}:${service.id}`,
      });
    }

    // 3) Partos esperados: hembras PRENADA_CONFIRMADA / GESTANTE_AVANZADA con servicio hace 260-290 días
    const pregnantFemales = await this.prisma.animal.findMany({
      where: {
        organizationId,
        isActive: true,
        sex: 'FEMALE',
        femaleStatus: { in: ['PRENADA_CONFIRMADA', 'GESTANTE_AVANZADA'] },
      },
      select: {
        id: true,
        farmId: true,
        officialTag: true,
        privateTag: true,
        name: true,
      },
    });

    // Precargar el último servicio de TODAS las preñadas en una sola query
    // (antes: 1 findFirst por hembra dentro del loop → N+1). Como ordenamos por
    // fecha asc, la última escritura en el Map gana = el servicio más reciente.
    const pregnantIds = pregnantFemales.map((f) => f.id);
    const pregnantServices = pregnantIds.length
      ? await this.prisma.animalEvent.findMany({
          where: {
            organizationId,
            animalId: { in: pregnantIds },
            eventType: { in: ['INSEMINATION', 'NATURAL_MATING'] },
          },
          select: { animalId: true, eventDate: true },
          orderBy: { eventDate: 'asc' },
        })
      : [];
    const lastServiceByAnimal = new Map<string, Date>();
    for (const s of pregnantServices) lastServiceByAnimal.set(s.animalId, s.eventDate);

    for (const f of pregnantFemales) {
      // Buscar el último servicio (precargado)
      const lastServiceDate = lastServiceByAnimal.get(f.id);
      if (!lastServiceDate) continue;
      const expectedCalving = addDays(lastServiceDate, 283); // promedio bovino
      const daysToCalving = daysFromNow(expectedCalving);
      if (daysToCalving < -7 || daysToCalving > 30) continue;
      const tag = f.officialTag ?? f.privateTag ?? f.name ?? f.id.slice(0, 8);
      await this.notifications.upsert({
        organizationId,
        type: NotificationType.BIRTH_EXPECTED,
        severity: daysToCalving <= 7 ? NotificationSeverity.WARNING : NotificationSeverity.INFO,
        title: 'Parto próximo',
        message:
          daysToCalving < 0
            ? `${tag}: parto esperado hace ${Math.abs(daysToCalving)} días (verificar).`
            : daysToCalving === 0
            ? `${tag}: parto esperado hoy.`
            : `${tag}: parto esperado en ${daysToCalving} día${daysToCalving === 1 ? '' : 's'}.`,
        link: `/farms/${f.farmId}/animals/${f.id}`,
        animalId: f.id,
        farmId: f.farmId,
        dedupeKey: `birth-expected:${f.id}:${expectedCalving.toISOString().slice(0, 10)}`,
      });
      created.push({
        type: NotificationType.BIRTH_EXPECTED,
        key: `birth-expected:${f.id}`,
      });
    }

    // 4) Celo esperado: hembras VACIA con CIO/celo hace ~21 días sin servicio posterior
    const heats = await this.prisma.animalEvent.findMany({
      where: {
        organizationId,
        eventType: 'HEAT',
        eventDate: { gte: addDays(new Date(), -25), lte: addDays(new Date(), -17) },
      },
      include: {
        animal: {
          select: {
            id: true,
            farmId: true,
            officialTag: true,
            privateTag: true,
            name: true,
            femaleStatus: true,
            isActive: true,
          },
        },
      },
    });

    // Precargar los servicios de los animales con celo reciente en una sola query
    // (antes: 1 findFirst por celo → N+1). Guardamos la fecha de servicio MÁS RECIENTE
    // por animal; basta compararla contra la fecha del celo.
    const heatAnimalIds = [...new Set(heats.map((h) => h.animalId))];
    const heatFollowups = heatAnimalIds.length
      ? await this.prisma.animalEvent.findMany({
          where: {
            organizationId,
            animalId: { in: heatAnimalIds },
            eventType: { in: ['INSEMINATION', 'NATURAL_MATING'] },
          },
          select: { animalId: true, eventDate: true },
          orderBy: { eventDate: 'asc' },
        })
      : [];
    const lastFollowupByAnimal = new Map<string, Date>();
    for (const s of heatFollowups) lastFollowupByAnimal.set(s.animalId, s.eventDate);

    for (const heat of heats) {
      if (!heat.animal.isActive) continue;
      if (heat.animal.femaleStatus === 'PRENADA_CONFIRMADA' || heat.animal.femaleStatus === 'GESTANTE_AVANZADA') continue;
      // Saltar si ya hay un servicio posterior al celo (precargado)
      const followupDate = lastFollowupByAnimal.get(heat.animalId);
      if (followupDate && followupDate > heat.eventDate) continue;
      const tag =
        heat.animal.officialTag ??
        heat.animal.privateTag ??
        heat.animal.name ??
        heat.animal.id.slice(0, 8);
      const expected = addDays(heat.eventDate, 21);
      const daysToHeat = daysFromNow(expected);
      await this.notifications.upsert({
        organizationId,
        type: NotificationType.HEAT_EXPECTED,
        severity: NotificationSeverity.INFO,
        title: 'Celo esperado',
        message:
          daysToHeat <= 0
            ? `${tag}: celo esperado hoy/atrasado (vigilar).`
            : `${tag}: próximo celo esperado en ${daysToHeat} día${daysToHeat === 1 ? '' : 's'}.`,
        link: `/farms/${heat.animal.farmId}/animals/${heat.animal.id}`,
        animalId: heat.animal.id,
        farmId: heat.animal.farmId,
        dedupeKey: `heat-expected:${heat.animal.id}:${expected.toISOString().slice(0, 10)}`,
      });
      created.push({ type: NotificationType.HEAT_EXPECTED, key: `heat-expected:${heat.animal.id}` });
    }

    // 5) Insumos con stock bajo
    const lowStock = await this.prisma.supply.findMany({
      where: { organizationId, isActive: true },
    });
    let lowStockCount = 0;
    for (const s of lowStock) {
      if (Number(s.currentStock) <= Number(s.minStock) && Number(s.minStock) > 0) {
        lowStockCount++;
        await this.notifications.upsert({
          organizationId,
          type: NotificationType.LOW_STOCK,
          severity:
            Number(s.currentStock) === 0
              ? NotificationSeverity.CRITICAL
              : NotificationSeverity.WARNING,
          title: 'Stock bajo de insumo',
          message: `${s.name}: ${Number(s.currentStock)} ${s.unit} (mínimo: ${Number(s.minStock)}).`,
          link: '/supplies',
          dedupeKey: `low-stock:${s.id}:${new Date().toISOString().slice(0, 10)}`,
        });
        created.push({ type: NotificationType.LOW_STOCK, key: `low-stock:${s.id}` });
      }
      // Próximo a vencer (≤30 días)
      if (s.expiresAt) {
        const daysToExpire = daysFromNow(s.expiresAt);
        if (daysToExpire >= 0 && daysToExpire <= 30) {
          await this.notifications.upsert({
            organizationId,
            type: NotificationType.EXPIRING_SUPPLY,
            severity:
              daysToExpire <= 7
                ? NotificationSeverity.WARNING
                : NotificationSeverity.INFO,
            title: 'Insumo próximo a vencer',
            message: `${s.name}: vence en ${daysToExpire} día${daysToExpire === 1 ? '' : 's'} (${s.expiresAt.toISOString().slice(0, 10)}).`,
            link: '/supplies',
            dedupeKey: `expiring:${s.id}:${s.expiresAt.toISOString().slice(0, 10)}`,
          });
          created.push({
            type: NotificationType.EXPIRING_SUPPLY,
            key: `expiring:${s.id}`,
          });
        }
      }
    }

    // 6) Potreros: sobrepastoreo y descanso completado
    const paddocks = await this.prisma.paddock.findMany({
      where: { organizationId, isActive: true },
      include: {
        occupations: {
          where: { actualEndDate: null },
          orderBy: { startDate: 'desc' },
          take: 1,
        },
      },
    });
    let paddockAlertsCount = 0;
    for (const p of paddocks) {
      const current = p.occupations[0];
      if (current) {
        const elapsed = Math.floor(
          (Date.now() - new Date(current.startDate).getTime()) / DAY_MS,
        );
        if (elapsed > current.plannedDays) {
          paddockAlertsCount++;
          await this.notifications.upsert({
            organizationId,
            type: NotificationType.PADDOCK_OVERGRAZING,
            severity: NotificationSeverity.WARNING,
            title: 'Posible sobrepastoreo',
            message: `Potrero ${p.name}: lleva ${elapsed} días ocupado (planificado ${current.plannedDays}).`,
            link: `/farms/${p.farmId}/paddocks`,
            farmId: p.farmId,
            dedupeKey: `overgrazing:${p.id}:${current.id}`,
          });
          created.push({
            type: NotificationType.PADDOCK_OVERGRAZING,
            key: `overgrazing:${p.id}`,
          });
        }
      } else if (p.status === 'RESTING') {
        // Si descansa hace más de 30 días, sugerir disponibilidad
        const lastOccupation = await this.prisma.paddockOccupation.findFirst({
          where: { paddockId: p.id },
          orderBy: { actualEndDate: 'desc' },
        });
        if (lastOccupation?.actualEndDate) {
          const restDays = Math.floor(
            (Date.now() - new Date(lastOccupation.actualEndDate).getTime()) / DAY_MS,
          );
          if (restDays >= 30) {
            paddockAlertsCount++;
            await this.notifications.upsert({
              organizationId,
              type: NotificationType.PADDOCK_REST_READY,
              severity: NotificationSeverity.INFO,
              title: 'Potrero listo para ocupar',
              message: `Potrero ${p.name}: lleva ${restDays} días descansando.`,
              link: `/farms/${p.farmId}/paddocks`,
              farmId: p.farmId,
              dedupeKey: `rest-ready:${p.id}:${lastOccupation.actualEndDate.toISOString().slice(0, 10)}`,
            });
          }
        }
      }
    }

    // 7) Tareas vencidas
    const overdueTasks = await this.prisma.task.findMany({
      where: {
        organizationId,
        status: { in: ['PENDING', 'IN_PROGRESS'] },
        dueDate: { lt: new Date() },
      },
      include: { worker: { select: { fullName: true } } },
    });
    for (const t of overdueTasks) {
      const overdueDays = t.dueDate
        ? Math.floor((Date.now() - new Date(t.dueDate).getTime()) / DAY_MS)
        : 0;
      await this.notifications.upsert({
        organizationId,
        type: NotificationType.TASK_OVERDUE,
        severity: overdueDays > 7 ? NotificationSeverity.WARNING : NotificationSeverity.INFO,
        title: 'Tarea vencida',
        message: `${t.title}${t.worker ? ` (${t.worker.fullName})` : ''}: ${overdueDays} día${overdueDays === 1 ? '' : 's'} de retraso.`,
        link: `/farms/${t.farmId}/tasks`,
        farmId: t.farmId,
        dedupeKey: `task-overdue:${t.id}:${new Date().toISOString().slice(0, 10)}`,
      });
      created.push({ type: NotificationType.TASK_OVERDUE, key: `task-overdue:${t.id}` });
    }

    // 8) Email sobre alertas CRITICAL recién creadas (sin spam: una vez por dedupeKey)
    await this.dispatchCriticalEmails(organizationId);

    return {
      organizationId,
      processed: {
        withholdings: animalsWithWithholdings.length,
        services: recentServices.length,
        pregnantFemales: pregnantFemales.length,
        heats: heats.length,
        lowStockSupplies: lowStockCount,
        paddockAlerts: paddockAlertsCount,
        overdueTasks: overdueTasks.length,
      },
      generated: created.length,
    };
  }

  /** Envía un email a los owners de la organización por cada notificación CRITICAL sin leer. */
  private async dispatchCriticalEmails(organizationId: string) {
    const criticalUnread = await this.prisma.notification.findMany({
      where: {
        organizationId,
        severity: 'CRITICAL',
        isRead: false,
        createdAt: { gte: addDays(new Date(), -1) },
      },
      orderBy: { createdAt: 'desc' },
      take: 10,
    });
    if (criticalUnread.length === 0) return;

    const owners = await this.prisma.organizationUser.findMany({
      where: { organizationId, role: { in: ['OWNER', 'VETERINARIAN'] } },
      include: { user: { select: { email: true, isActive: true } } },
    });
    const recipients = owners
      .filter((o) => o.user.isActive)
      .map((o) => o.user.email);
    if (recipients.length === 0) return;

    const org = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: { name: true },
    });

    for (const n of criticalUnread) {
      const link = n.link
        ? `${process.env.FRONTEND_URL ?? 'http://localhost:5173'}${n.link}`
        : undefined;
      await this.email.send({
        to: recipients,
        subject: `[AgriTech] ${n.title}`,
        html: this.email.renderAlertEmail({
          title: n.title,
          message: n.message,
          severity: n.severity,
          link,
          orgName: org?.name,
        }),
      });
    }
  }
}
