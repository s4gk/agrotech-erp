import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { SetPhoneDto } from './people.dto';

/** Perfil de una persona del directorio (usuario del sistema o trabajador). */
export interface PersonProfile {
  actorType: 'USER' | 'WORKER';
  actorId: string;
  name: string;
  role: string;
  phone: string | null;
  /** ¿Tiene teléfono y por tanto el bot lo reconoce? */
  linked: boolean;
  email?: string | null;
  document?: string | null;
  farm?: string | null;
  hireDate?: string | null;
}

/**
 * Directorio unificado de personas de la organización: usuarios del sistema
 * (miembros con cuenta) y trabajadores de campo. Centraliza la asignación del
 * teléfono de WhatsApp (lo que el chatbot usa para reconocer a quien escribe),
 * que aquí es OBLIGATORIO.
 */
@Injectable()
export class PeopleService {
  constructor(private readonly prisma: PrismaService) {}

  async list(organizationId: string): Promise<{ users: PersonProfile[]; workers: PersonProfile[] }> {
    const members = await this.prisma.organizationUser.findMany({
      where: { organizationId },
      include: {
        user: {
          select: { id: true, firstName: true, lastName: true, email: true, phone: true, isActive: true },
        },
      },
      orderBy: { createdAt: 'asc' },
    });

    const workers = await this.prisma.worker.findMany({
      where: { organizationId, isActive: true },
      select: {
        id: true,
        fullName: true,
        role: true,
        phone: true,
        documentNumber: true,
        hireDate: true,
        farm: { select: { name: true } },
      },
      orderBy: { fullName: 'asc' },
    });

    return {
      users: members
        .filter((m) => m.user.isActive)
        .map((m) => ({
          actorType: 'USER' as const,
          actorId: m.user.id,
          name: `${m.user.firstName} ${m.user.lastName}`.trim() || m.user.email,
          role: m.role,
          phone: m.user.phone ?? null,
          linked: Boolean(m.user.phone),
          email: m.user.email,
        })),
      workers: workers.map((w) => ({
        actorType: 'WORKER' as const,
        actorId: w.id,
        name: w.fullName,
        role: w.role ?? 'Trabajador',
        phone: w.phone ?? null,
        linked: Boolean(w.phone),
        document: w.documentNumber ?? null,
        farm: w.farm?.name ?? null,
        hireDate: w.hireDate ? w.hireDate.toISOString().slice(0, 10) : null,
      })),
    };
  }

  /** Asigna el teléfono (obligatorio) de una persona, acotado al tenant. */
  async setPhone(organizationId: string, dto: SetPhoneDto): Promise<{ ok: true; phone: string }> {
    const phone = this.normalizePhone(dto.phone);
    if (!phone) throw new BadRequestException('El teléfono es obligatorio.');

    if (dto.actorType === 'USER') {
      const membership = await this.prisma.organizationUser.findFirst({
        where: { organizationId, userId: dto.actorId },
        select: { id: true },
      });
      if (!membership) throw new NotFoundException('El usuario no pertenece a esta organización.');
      await this.prisma.user.update({ where: { id: dto.actorId }, data: { phone } });
    } else {
      const worker = await this.prisma.worker.findFirst({
        where: { organizationId, id: dto.actorId },
        select: { id: true },
      });
      if (!worker) throw new NotFoundException('El trabajador no pertenece a esta organización.');
      await this.prisma.worker.update({ where: { id: dto.actorId }, data: { phone } });
    }

    return { ok: true, phone };
  }

  /** Normaliza a `+<dígitos>`; cadena vacía si no hay dígitos válidos. */
  private normalizePhone(raw: string): string {
    const digits = (raw ?? '').replace(/\D/g, '');
    return digits.length >= 7 ? `+${digits}` : '';
  }
}
