import { ApiProperty } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { PageMetaDto } from '../../../../common/pagination/page-meta.dto';

/**
 * DTOs de respuesta (contrato Swagger) del módulo Organizations. Espeja los
 * campos escalares del modelo Prisma `Organization` más el campo `role`
 * (membresía del usuario) y el conteo opcional de fincas (_count.farms).
 * NO altera el runtime; solo documenta /api/docs.
 */

// ─── Conteo de relaciones (presente solo en findAllForUser) ─────────────────

export class OrgCountDto {
  @ApiProperty({ description: 'Número de fincas en la organización' })
  farms!: number;
}

// ─── Respuesta única de Organization ────────────────────────────────────────

export class OrganizationResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ required: false, nullable: true })
  taxId?: string | null;

  @ApiProperty({ description: 'Código de país ISO 3166-1 alpha-2' })
  country!: string;

  @ApiProperty({ description: 'Código de moneda ISO 4217' })
  currency!: string;

  @ApiProperty({ format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: Date;

  @ApiProperty({ enum: UserRole, description: 'Rol del usuario en esta organización' })
  role!: UserRole;

  @ApiProperty({
    required: false,
    nullable: true,
    type: () => OrgCountDto,
    description: 'Conteos de relaciones (presente en listado)',
  })
  _count?: OrgCountDto | null;
}

/** Sobre uniforme `{ data, meta }` para el listado de organizaciones. */
export class PaginatedOrganizationResponseDto {
  @ApiProperty({ type: () => OrganizationResponseDto, isArray: true })
  data!: OrganizationResponseDto[];

  @ApiProperty({ type: () => PageMetaDto })
  meta!: PageMetaDto;
}
