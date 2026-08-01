import { Injectable, NotFoundException } from '@nestjs/common';
import { TaskStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  SAFETY_TAKE,
  resolveListWindow,
  buildPageFromWindow,
} from '../../common/pagination/paginate.util';
import {
  CreateWorkerDto,
  UpdateWorkerDto,
  CreateWorkLogDto,
  CreateTaskDto,
  UpdateTaskDto,
} from './dto/workforce.dto';

@Injectable()
export class WorkforceService {
  constructor(private readonly prisma: PrismaService) {}

  // ─── workers ───
  async listWorkers(
    organizationId: string,
    farmId?: string,
    params: { page?: number; limit?: number } = {},
  ) {
    const where = {
      organizationId,
      isActive: true,
      ...(farmId ? { farmId } : {}),
    };
    // Sin page/limit → comportamiento anterior (hasta SAFETY_TAKE, orden por nombre asc).
    const w = resolveListWindow(params, SAFETY_TAKE);
    const [data, total] = await this.prisma.$transaction([
      this.prisma.worker.findMany({
        where,
        orderBy: { fullName: 'asc' },
        skip: w.skip,
        take: w.take,
      }),
      this.prisma.worker.count({ where }),
    ]);
    return buildPageFromWindow(data, total, w);
  }

  async createWorker(organizationId: string, dto: CreateWorkerDto) {
    return this.prisma.worker.create({
      data: {
        organizationId,
        farmId: dto.farmId,
        fullName: dto.fullName,
        documentNumber: dto.documentNumber,
        role: dto.role,
        phone: dto.phone,
        baseSalary: dto.baseSalary,
        hireDate: dto.hireDate ? new Date(dto.hireDate) : undefined,
      },
    });
  }

  async updateWorker(id: string, organizationId: string, dto: UpdateWorkerDto) {
    const worker = await this.prisma.worker.findFirst({
      where: { id, organizationId, isActive: true },
    });
    if (!worker) throw new NotFoundException('Trabajador no encontrado');
    return this.prisma.worker.update({ where: { id }, data: { ...dto } });
  }

  async removeWorker(id: string, organizationId: string) {
    const worker = await this.prisma.worker.findFirst({
      where: { id, organizationId, isActive: true },
    });
    if (!worker) throw new NotFoundException('Trabajador no encontrado');
    return this.prisma.worker.update({
      where: { id },
      data: { isActive: false },
    });
  }

  // ─── work logs ───
  async listWorkLogs(
    organizationId: string,
    params: { workerId?: string; from?: string; to?: string } = {},
  ) {
    return this.prisma.workLog.findMany({
      where: {
        organizationId,
        ...(params.workerId ? { workerId: params.workerId } : {}),
        ...(params.from || params.to
          ? {
              workDate: {
                ...(params.from ? { gte: new Date(params.from) } : {}),
                ...(params.to ? { lte: new Date(params.to) } : {}),
              },
            }
          : {}),
      },
      orderBy: { workDate: 'desc' },
      include: { worker: { select: { id: true, fullName: true } } },
      take: SAFETY_TAKE, // tope de seguridad; respuesta sigue siendo array plano
    });
  }

  async createWorkLog(organizationId: string, dto: CreateWorkLogDto) {
    const worker = await this.prisma.worker.findFirst({
      where: { id: dto.workerId, organizationId, isActive: true },
    });
    if (!worker) throw new NotFoundException('Trabajador no encontrado');
    return this.prisma.workLog.create({
      data: {
        organizationId,
        workerId: dto.workerId,
        workDate: new Date(dto.workDate),
        hours: dto.hours,
        kind: dto.kind ?? 'REGULAR',
        notes: dto.notes,
      },
    });
  }

  async monthlyPayroll(organizationId: string, year: number, month: number) {
    const start = new Date(year, month - 1, 1);
    const end = new Date(year, month, 0, 23, 59, 59);
    const workers = await this.prisma.worker.findMany({
      where: { organizationId, isActive: true },
      include: {
        workLogs: { where: { workDate: { gte: start, lte: end } } },
      },
    });
    return workers.map((w) => {
      const hoursRegular = w.workLogs
        .filter((l) => l.kind === 'REGULAR')
        .reduce((acc, l) => acc + Number(l.hours), 0);
      const hoursOvertime = w.workLogs
        .filter((l) => l.kind === 'OVERTIME')
        .reduce((acc, l) => acc + Number(l.hours), 0);
      const hoursHoliday = w.workLogs
        .filter((l) => l.kind === 'HOLIDAY')
        .reduce((acc, l) => acc + Number(l.hours), 0);
      return {
        workerId: w.id,
        fullName: w.fullName,
        role: w.role,
        baseSalary: Number(w.baseSalary ?? 0),
        hoursRegular,
        hoursOvertime,
        hoursHoliday,
        totalHours: hoursRegular + hoursOvertime + hoursHoliday,
        daysWorked: w.workLogs.length,
      };
    });
  }

  // ─── tasks ───
  async listTasks(farmId: string, organizationId: string) {
    const tasks = await this.prisma.task.findMany({
      where: { farmId, organizationId },
      orderBy: [{ priority: 'desc' }, { dueDate: 'asc' }, { createdAt: 'desc' }],
      include: { worker: { select: { id: true, fullName: true } } },
    });
    const grouped: Record<TaskStatus, typeof tasks> = {
      PENDING: [],
      IN_PROGRESS: [],
      DONE: [],
      CANCELLED: [],
    };
    for (const t of tasks) grouped[t.status].push(t);
    return grouped;
  }

  async createTask(farmId: string, organizationId: string, dto: CreateTaskDto) {
    return this.prisma.task.create({
      data: {
        organizationId,
        farmId,
        title: dto.title,
        description: dto.description,
        workerId: dto.workerId,
        dueDate: dto.dueDate ? new Date(dto.dueDate) : undefined,
        priority: dto.priority ?? 'MEDIUM',
      },
    });
  }

  async updateTask(id: string, organizationId: string, dto: UpdateTaskDto) {
    const task = await this.prisma.task.findFirst({ where: { id, organizationId } });
    if (!task) throw new NotFoundException('Tarea no encontrada');
    const completedAt =
      dto.status === 'DONE' && task.status !== 'DONE'
        ? new Date()
        : dto.status && dto.status !== 'DONE'
        ? null
        : task.completedAt;
    return this.prisma.task.update({
      where: { id },
      data: {
        ...dto,
        dueDate: dto.dueDate ? new Date(dto.dueDate) : undefined,
        completedAt,
      },
    });
  }

  async removeTask(id: string, organizationId: string) {
    const task = await this.prisma.task.findFirst({ where: { id, organizationId } });
    if (!task) throw new NotFoundException('Tarea no encontrada');
    return this.prisma.task.delete({ where: { id } });
  }
}
