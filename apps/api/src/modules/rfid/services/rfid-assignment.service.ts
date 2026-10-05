import { Injectable, BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import {
  AnimalEventType,
  RfidAssignmentEndReason,
  RfidTagClass,
  RfidTagType,
} from '@agrotech/shared';
import { normalizeEpc } from '../lib/epc';
import { RfidResolverService } from './rfid-resolver.service';
import { EventStoreService } from '../../traceability/event-store.service';

export interface AssignTagInput {
  epc: string;
  animalId: string;
  tagType: RfidTagType;
  tagClass?: RfidTagClass;
  protocol?: string;
  manufacturer?: string;
  /**
   * Mover la chapeta desde el animal que la tenga. Sin esto, asignar un EPC ya
   * en uso se rechaza en vez de robárselo al otro animal en silencio.
   */
  reassign?: boolean;
}

@Injectable()
export class RfidAssignmentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly resolver: RfidResolverService,
    private readonly eventStore: EventStoreService,
  ) {}

  /** Alta/obtención de un tag por EPC (idempotente por (org, epc)). */
  async upsertTag(organizationId: string, input: { epc: string; rawValue?: string; tagType: RfidTagType; tagClass?: RfidTagClass; protocol?: string; manufacturer?: string }) {
    const norm = normalizeEpc(input.epc);
    const epc = norm.epc || input.epc;
    const tagClass =
      input.tagClass ??
      ([RfidTagType.SMART_COLLAR, RfidTagType.ACTIVITY_SENSOR, RfidTagType.TEMP_SENSOR, RfidTagType.ACTIVE_TAG].includes(
        input.tagType,
      )
        ? RfidTagClass.ACTIVE
        : RfidTagClass.PASSIVE);

    return this.prisma.rfidTag.upsert({
      where: { organizationId_epc: { organizationId, epc } },
      create: {
        organizationId,
        epc,
        rawValue: input.rawValue,
        tagClass,
        tagType: input.tagType,
        protocol: input.protocol ?? (norm.valid ? 'ISO_11784_85_FDXB' : undefined),
        countryCode: norm.countryCode || undefined,
        manufacturer: input.manufacturer,
      },
      update: {},
    });
  }

  /** Asigna un tag a un animal. Invariante: una sola asignación activa por tag y por animal. */
  async assign(organizationId: string, input: AssignTagInput, actorId?: string) {
    const animal = await this.prisma.animal.findFirst({ where: { id: input.animalId, organizationId } });
    if (!animal) throw new NotFoundException('Animal no encontrado');

    const tag = await this.upsertTag(organizationId, input);

    // Una chapeta que ya está puesta en otro animal NO se mueve sin decirlo.
    //
    // Antes esto cerraba la asignación anterior en silencio y creaba la nueva:
    // el operario tecleaba mal el animal, la chapeta cambiaba de dueño sin un
    // solo aviso, y a partir de ahí cada pesaje y cada tratamiento leídos con
    // esa chapeta se registraban en la vaca equivocada. El único rastro era una
    // nota. Ahora hay que pedir el traslado explícitamente.
    const activa = await this.prisma.rfidAssignment.findFirst({
      where: { tagId: tag.id, organizationId, removedAt: null },
      include: { animal: { select: { id: true, officialTag: true, privateTag: true, name: true } } },
    });
    if (activa && activa.animalId !== input.animalId && !input.reassign) {
      const otro = activa.animal;
      const etiqueta = otro?.officialTag ?? otro?.privateTag ?? otro?.name ?? otro?.id.slice(0, 8);
      throw new ConflictException(
        `Esa chapeta ya está asignada al animal ${etiqueta}. ` +
          'Si de verdad la vas a mover, repite la operación con reassign=true.',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      // Cerrar la asignación activa de ESE tag. Si llegó aquí con otro animal,
      // fue con `reassign` explícito, así que el motivo es un traslado, no un
      // error del sistema.
      await tx.rfidAssignment.updateMany({
        where: { tagId: tag.id, organizationId, removedAt: null },
        data: {
          removedAt: new Date(),
          removedReason: activa && activa.animalId !== input.animalId
            ? RfidAssignmentEndReason.REASSIGNED
            : RfidAssignmentEndReason.ERROR,
        },
      });
      // Cerrar asignación activa del ANIMAL (si tenía otro tag del mismo tipo) — opcional: permitimos múltiples tipos.
      const assignment = await tx.rfidAssignment.create({
        data: {
          organizationId,
          tagId: tag.id,
          animalId: input.animalId,
          assignedAt: new Date(),
          assignedById: actorId,
        },
      });

      await this.eventStore.append(
        organizationId,
        {
          animalId: input.animalId,
          eventType: AnimalEventType.NOTE,
          data: { kind: 'RFID_TAG_ASSIGNED', epc: tag.epc, tagType: input.tagType },
          notes: `Tag RFID asignado: ${tag.epc}`,
        },
        actorId,
      );
      await this.resolver.invalidate(organizationId, tag.epc);
      return { tag, assignment };
    });
  }

  /** Remueve la asignación activa de un tag. */
  async remove(organizationId: string, tagId: string, reason: RfidAssignmentEndReason, actorId?: string) {
    const active = await this.prisma.rfidAssignment.findFirst({
      where: { tagId, organizationId, removedAt: null },
      include: { tag: true },
    });
    if (!active) throw new BadRequestException('El tag no tiene asignación activa');

    await this.prisma.rfidAssignment.update({
      where: { id: active.id },
      data: { removedAt: new Date(), removedReason: reason },
    });
    await this.eventStore.append(
      organizationId,
      {
        animalId: active.animalId,
        eventType: AnimalEventType.NOTE,
        data: { kind: 'RFID_TAG_REMOVED', epc: active.tag.epc, reason },
        notes: `Tag RFID removido: ${active.tag.epc} (${reason})`,
      },
      actorId,
    );
    await this.resolver.invalidate(organizationId, active.tag.epc);
    return { removed: true };
  }

  /** Reemplaza el tag de un animal por uno nuevo (cierra el viejo, abre el nuevo enlazado). */
  async replace(organizationId: string, oldTagId: string, newInput: AssignTagInput, actorId?: string) {
    const active = await this.prisma.rfidAssignment.findFirst({
      where: { tagId: oldTagId, organizationId, removedAt: null },
      include: { tag: true },
    });
    if (!active) throw new BadRequestException('El tag a reemplazar no tiene asignación activa');

    const newTag = await this.upsertTag(organizationId, newInput);
    await this.prisma.rfidAssignment.update({
      where: { id: active.id },
      data: { removedAt: new Date(), removedReason: RfidAssignmentEndReason.REPLACED, replacedByTagId: newTag.id },
    });
    const assignment = await this.prisma.rfidAssignment.create({
      data: {
        organizationId,
        tagId: newTag.id,
        animalId: active.animalId,
        assignedAt: new Date(),
        assignedById: actorId,
      },
    });
    await this.prisma.rfidTag.update({ where: { id: oldTagId }, data: { status: 'RETIRED' } });

    await this.eventStore.append(
      organizationId,
      {
        animalId: active.animalId,
        eventType: AnimalEventType.NOTE,
        data: { kind: 'RFID_TAG_REPLACED', oldEpc: active.tag.epc, newEpc: newTag.epc },
        notes: `Tag RFID reemplazado: ${active.tag.epc} → ${newTag.epc}`,
      },
      actorId,
    );
    await this.resolver.invalidate(organizationId, active.tag.epc);
    await this.resolver.invalidate(organizationId, newTag.epc);
    return { oldTagId, newTag, assignment };
  }

  /** Tags actuales (activos) de un animal. */
  /**
   * Índice EPC → animal de las chapetas activas, para resolver el lector RFID
   * EN EL TELÉFONO. En el brete no hay señal: preguntarle al servidor por cada
   * animal que pasa por la manga no es una opción. Se descarga con la finca y
   * el teléfono busca ahí; solo lo que no está se encola como lectura pendiente.
   * Devuelve lo mínimo (dos ids) porque viaja entero a IndexedDB.
   */
  async tagIndex(organizationId: string, farmId?: string) {
    const rows = await this.prisma.rfidAssignment.findMany({
      where: {
        organizationId,
        removedAt: null,
        tag: { status: 'ACTIVE' },
        ...(farmId ? { animal: { farmId } } : {}),
      },
      select: { animalId: true, tag: { select: { epc: true } } },
    });
    return rows.map((r) => ({ epc: r.tag.epc, animalId: r.animalId }));
  }

  async animalTags(organizationId: string, animalId: string) {
    return this.prisma.rfidAssignment.findMany({
      where: { organizationId, animalId, removedAt: null },
      include: { tag: true },
    });
  }
}
