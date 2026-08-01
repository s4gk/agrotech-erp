import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AnimalEventType, BatchEventType, BatchMoveReason } from '@agrotech/shared';
import { PaddockStatus, Prisma } from '@prisma/client';
import { WeightsService } from '../weights/weights.service';
import { HealthService } from '../health/health.service';
import { BatchesService } from './batches.service';
import {
  TransferDto,
  RemoveDto,
  GroupWeighingDto,
  BatchVaccinationDto,
  StatusChangeDto,
  MovePaddockDto,
  SplitDto,
  MergeDto,
} from './dto/batch.dto';

@Injectable()
export class BatchOperationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly batches: BatchesService,
    private readonly weights: WeightsService,
    private readonly health: HealthService,
  ) {}

  /** Transfiere animales de un lote a otro (cierra membresía origen, abre destino). */
  async transfer(
    organizationId: string,
    fromBatchId: string,
    dto: TransferDto,
    createdById?: string,
    client?: Prisma.TransactionClient,
  ) {
    const date = dto.date ? new Date(dto.date) : new Date();

    const run = async (tx: Prisma.TransactionClient) => {
      const [from, to] = await Promise.all([
        tx.animalBatch.findFirst({ where: { id: fromBatchId, organizationId } }),
        tx.animalBatch.findFirst({ where: { id: dto.toBatchId, organizationId } }),
      ]);
      if (!from) throw new NotFoundException('Lote origen no encontrado');
      if (!to) throw new NotFoundException('Lote destino no encontrado');
      if (from.farmId !== to.farmId)
        throw new BadRequestException('Los lotes deben pertenecer a la misma finca');

      for (const animalId of dto.animalIds) {
        const active = await tx.batchMembership.findFirst({
          where: { animalId, batchId: fromBatchId, leftAt: null },
        });
        if (!active) continue; // no era miembro activo del origen
        await tx.batchMembership.update({
          where: { id: active.id },
          data: { leftAt: date, leaveReason: BatchMoveReason.TRANSFER },
        });
        await tx.batchMembership.create({
          data: {
            organizationId,
            batchId: dto.toBatchId,
            animalId,
            joinedAt: date,
            joinReason: BatchMoveReason.TRANSFER,
            fromBatchId,
          },
        });
        await tx.animalEvent.create({
          data: {
            animalId,
            organizationId,
            eventType: AnimalEventType.TRANSFER,
            eventDate: date,
            data: { fromBatchId, toBatchId: dto.toBatchId },
            notes: dto.notes,
          },
        });
      }

      // Recalcular denormalizados dentro de la misma transacción que muta membresías.
      await this.batches.refreshDenormalized(fromBatchId, tx);
      await this.batches.refreshDenormalized(dto.toBatchId, tx);

      await tx.batchEvent.createMany({
        data: [
          {
            organizationId,
            batchId: fromBatchId,
            eventType: BatchEventType.TRANSFER_OUT,
            eventDate: date,
            affectedCount: dto.animalIds.length,
            data: { animalIds: dto.animalIds, toBatchId: dto.toBatchId },
            createdById,
          },
          {
            organizationId,
            batchId: dto.toBatchId,
            eventType: BatchEventType.TRANSFER_IN,
            eventDate: date,
            affectedCount: dto.animalIds.length,
            data: { animalIds: dto.animalIds, fromBatchId },
            createdById,
          },
        ],
      });

      return { transferred: dto.animalIds.length, from: fromBatchId, to: dto.toBatchId };
    };

    if (client) return run(client);
    return this.prisma.$transaction(run);
  }

  /** Saca animales del lote (venta/muerte/liberación). En cuarentena, retorna al lote previo. */
  async remove(organizationId: string, batchId: string, dto: RemoveDto, createdById?: string) {
    const batch = await this.prisma.animalBatch.findFirst({ where: { id: batchId, organizationId } });
    if (!batch) throw new NotFoundException('Lote no encontrado');
    const date = dto.date ? new Date(dto.date) : new Date();
    const reason = dto.reason as BatchMoveReason;

    let returnedToPrevious = 0;
    const returnedBatchIds = new Set<string>();
    await this.prisma.$transaction(async (tx) => {
      for (const animalId of dto.animalIds) {
        const active = await tx.batchMembership.findFirst({
          where: { animalId, batchId, leftAt: null },
        });
        if (!active) continue;
        await tx.batchMembership.update({
          where: { id: active.id },
          data: { leftAt: date, leaveReason: reason },
        });

        // Cuarentena liberada → devolver al lote operativo previo
        if (reason === BatchMoveReason.RELEASE && active.fromBatchId) {
          await tx.batchMembership.create({
            data: {
              organizationId,
              batchId: active.fromBatchId,
              animalId,
              joinedAt: date,
              joinReason: BatchMoveReason.RETURN,
            },
          });
          returnedToPrevious++;
          returnedBatchIds.add(active.fromBatchId);
        }
      }
    });

    await this.batches.refreshDenormalized(batchId);
    // Refrescar también los lotes que recibieron retornos de cuarentena
    await Promise.all([...returnedBatchIds].map((id) => this.batches.refreshDenormalized(id)));
    await this.prisma.batchEvent.create({
      data: {
        organizationId,
        batchId,
        eventType: BatchEventType.TRANSFER_OUT,
        eventDate: date,
        affectedCount: dto.animalIds.length,
        data: { animalIds: dto.animalIds, reason, returnedToPrevious },
        createdById,
      },
    });
    return { removed: dto.animalIds.length, returnedToPrevious };
  }

  /** Pesaje grupal: modo báscula total (reparte promedio) o lista individual (delega en WeightsService). */
  async weighing(organizationId: string, batchId: string, dto: GroupWeighingDto, createdById?: string) {
    const memberIds = await this.batches.activeMemberIds(batchId);
    if (!memberIds.length) throw new BadRequestException('El lote no tiene animales activos');

    let weighed: number;
    let weightValues: number[] = [];

    if (dto.weights?.length) {
      weightValues = dto.weights.map((w) => w.weightKg);
      weighed = dto.weights.length;
    } else if (dto.totalWeightKg && dto.headCount) {
      const avg = +(dto.totalWeightKg / dto.headCount).toFixed(2);
      weightValues = memberIds.map(() => avg);
      weighed = memberIds.length;
    } else {
      throw new BadRequestException('Indique weights[] o (totalWeightKg + headCount)');
    }

    // Métricas del grupo
    const n = weightValues.length;
    const mean = weightValues.reduce((s, v) => s + v, 0) / n;
    const variance = weightValues.reduce((s, v) => s + (v - mean) ** 2, 0) / n;
    const sd = Math.sqrt(variance);
    const cv = mean > 0 ? +((sd / mean) * 100).toFixed(2) : 0; // uniformidad

    const summary = {
      weighed,
      avgWeightKg: +mean.toFixed(2),
      minKg: +Math.min(...weightValues).toFixed(2),
      maxKg: +Math.max(...weightValues).toFixed(2),
      uniformityCv: cv,
    };

    await this.prisma.$transaction(async (tx) => {
      if (dto.weights?.length) {
        // Lista individual → reutiliza el cálculo de GMD del WeightsService
        for (const w of dto.weights) {
          await this.weights.registerWeight(
            organizationId,
            {
              animalId: w.animalId,
              weightKg: w.weightKg,
              weightDate: dto.weighDate,
              bodyConditionScore: w.bodyConditionScore,
            },
            tx,
          );
        }
      } else {
        // Báscula de corral: reparte el promedio entre todos los miembros
        const avg = +(dto.totalWeightKg! / dto.headCount!).toFixed(2);
        for (const animalId of memberIds) {
          await this.weights.registerWeight(
            organizationId,
            { animalId, weightKg: avg, weightDate: dto.weighDate },
            tx,
          );
        }
      }

      await this.batches.refreshDenormalized(batchId, tx);

      await tx.batchEvent.create({
        data: {
          organizationId,
          batchId,
          eventType: BatchEventType.WEIGHING,
          eventDate: new Date(dto.weighDate),
          affectedCount: weighed,
          data: summary,
          notes: dto.notes,
          createdById,
        },
      });
    });

    return summary;
  }

  /** Vacunación masiva: reutiliza HealthService sobre los miembros del lote. */
  async vaccinate(organizationId: string, batchId: string, dto: BatchVaccinationDto, createdById?: string) {
    const memberIds = dto.animalIds?.length ? dto.animalIds : await this.batches.activeMemberIds(batchId);
    if (!memberIds.length) throw new BadRequestException('El lote no tiene animales para vacunar');

    const result = await this.health.registerVaccination(organizationId, {
      animalIds: memberIds,
      vaccine: dto.vaccine,
      doseMl: dto.doseMl,
      route: dto.route,
      applicationDate: dto.applicationDate,
      milkWithholdDays: dto.milkWithholdDays,
      meatWithholdDays: dto.meatWithholdDays,
      veterinarian: dto.veterinarian,
      lotNumber: dto.lotNumber,
    });

    await this.prisma.batchEvent.create({
      data: {
        organizationId,
        batchId,
        eventType: BatchEventType.VACCINATION,
        eventDate: new Date(dto.applicationDate),
        affectedCount: memberIds.length,
        data: { vaccine: dto.vaccine, doseMl: dto.doseMl, route: dto.route, count: memberIds.length },
        createdById,
      },
    });
    return { vaccinated: memberIds.length, health: result };
  }

  /** Cambio masivo de estado de los animales del lote. */
  async statusChange(organizationId: string, batchId: string, dto: StatusChangeDto, createdById?: string) {
    const memberIds = await this.batches.activeMemberIds(batchId);
    if (!memberIds.length) throw new BadRequestException('El lote no tiene animales activos');

    await this.prisma.animal.updateMany({
      where: { id: { in: memberIds }, organizationId },
      data: {
        ...(dto.femaleStatus && { femaleStatus: dto.femaleStatus }),
        ...(dto.maleStatus && { maleStatus: dto.maleStatus }),
      },
    });

    await this.prisma.batchEvent.create({
      data: {
        organizationId,
        batchId,
        eventType: BatchEventType.STATUS_CHANGE,
        eventDate: new Date(),
        affectedCount: memberIds.length,
        data: { femaleStatus: dto.femaleStatus, maleStatus: dto.maleStatus },
        notes: dto.notes,
        createdById,
      },
    });
    return { updated: memberIds.length };
  }

  /** Cambio de potrero del lote: actualiza paddock y abre PaddockOccupation. */
  async movePaddock(organizationId: string, batchId: string, dto: MovePaddockDto, createdById?: string) {
    const batch = await this.prisma.animalBatch.findFirst({ where: { id: batchId, organizationId } });
    if (!batch) throw new NotFoundException('Lote no encontrado');
    const paddock = await this.prisma.paddock.findFirst({
      where: { id: dto.paddockId, organizationId },
    });
    if (!paddock) throw new NotFoundException('Potrero no encontrado');

    await this.prisma.$transaction(async (tx) => {
      await tx.animalBatch.update({
        where: { id: batchId },
        data: { paddockId: dto.paddockId },
      });
      await tx.paddockOccupation.create({
        data: {
          organizationId,
          paddockId: dto.paddockId,
          startDate: new Date(),
          plannedDays: dto.plannedDays ?? 30,
          headCount: batch.headCount,
          batchLabel: batch.code,
        },
      });
      await tx.paddock.update({
        where: { id: dto.paddockId },
        data: { status: PaddockStatus.OCCUPIED },
      });
      await tx.batchEvent.create({
        data: {
          organizationId,
          batchId,
          eventType: BatchEventType.PADDOCK_CHANGE,
          eventDate: new Date(),
          affectedCount: batch.headCount,
          data: { paddockId: dto.paddockId, paddockName: paddock.name },
          createdById,
        },
      });
    });

    return { batchId, paddockId: dto.paddockId };
  }

  /** Divide el lote: crea uno nuevo y transfiere los animales que cumplen el criterio. */
  async split(organizationId: string, batchId: string, dto: SplitDto, createdById?: string) {
    const batch = await this.prisma.animalBatch.findFirst({ where: { id: batchId, organizationId } });
    if (!batch) throw new NotFoundException('Lote no encontrado');

    const members = await this.prisma.batchMembership.findMany({
      where: { batchId, leftAt: null },
      include: { animal: { select: { id: true, sex: true, currentWeightKg: true } } },
    });

    let selected: string[];
    if (dto.criterion === 'PESO') {
      if (dto.threshold == null) throw new BadRequestException('Falta threshold para criterio PESO');
      selected = members
        .filter((m) => m.animal.currentWeightKg != null && Number(m.animal.currentWeightKg) >= dto.threshold!)
        .map((m) => m.animal.id);
    } else if (dto.criterion === 'SEXO') {
      selected = members.filter((m) => m.animal.sex === 'MALE').map((m) => m.animal.id);
    } else {
      selected = dto.animalIds ?? [];
    }
    if (!selected.length) throw new BadRequestException('Ningún animal cumple el criterio de división');

    const newBatch = await this.prisma.$transaction(async (tx) => {
      const created = await this.batches.create(
        organizationId,
        { farmId: batch.farmId, code: dto.newBatchCode, batchType: batch.batchType as any },
        createdById,
        tx,
      );
      await this.transfer(
        organizationId,
        batchId,
        { animalIds: selected, toBatchId: created.id },
        createdById,
        tx,
      );
      await tx.batchEvent.create({
        data: {
          organizationId,
          batchId,
          eventType: BatchEventType.SPLIT,
          eventDate: new Date(),
          affectedCount: selected.length,
          data: { criterion: dto.criterion, newBatchId: created.id, count: selected.length },
          createdById,
        },
      });
      return created;
    });

    return { newBatchId: newBatch.id, moved: selected.length };
  }

  /** Fusiona varios lotes en uno destino. */
  async merge(organizationId: string, dto: MergeDto, createdById?: string) {
    const target = await this.prisma.animalBatch.findFirst({
      where: { id: dto.targetBatchId, organizationId },
    });
    if (!target) throw new NotFoundException('Lote destino no encontrado');

    let moved = 0;
    for (const sourceId of dto.sourceBatchIds) {
      if (sourceId === dto.targetBatchId) continue;
      const ids = await this.batches.activeMemberIds(sourceId);
      if (ids.length) {
        await this.transfer(
          organizationId,
          sourceId,
          { animalIds: ids, toBatchId: dto.targetBatchId },
          createdById,
        );
        moved += ids.length;
      }
      await this.batches.close(organizationId, sourceId, createdById);
    }
    await this.prisma.batchEvent.create({
      data: {
        organizationId,
        batchId: dto.targetBatchId,
        eventType: BatchEventType.MERGE,
        eventDate: new Date(),
        affectedCount: moved,
        data: { sourceBatchIds: dto.sourceBatchIds, moved },
        createdById,
      },
    });
    return { targetBatchId: dto.targetBatchId, merged: moved };
  }
}
