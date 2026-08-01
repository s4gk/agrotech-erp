import { ApiProperty } from '@nestjs/swagger';

/**
 * Forma de respuesta (contrato Swagger) de un socio/inversor. Espeja los campos
 * escalares del modelo Prisma `Partner`. Documenta /api/docs; NO altera el runtime
 * (los endpoints devuelven la entidad Prisma; los campos sensibles ya los
 * filtra el `omit` global de PrismaService).
 */
export class PartnerResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  organizationId!: string;

  @ApiProperty()
  fullName!: string;

  @ApiProperty({ required: false, nullable: true })
  taxId?: string | null;

  @ApiProperty({ required: false, nullable: true })
  email?: string | null;

  @ApiProperty({ required: false, nullable: true })
  phone?: string | null;

  @ApiProperty({ type: Number, description: 'Porcentaje de participación (0–100), Decimal(7,4)' })
  sharePercent!: number;

  @ApiProperty({ required: false, nullable: true })
  role?: string | null;

  @ApiProperty({ required: false, nullable: true, format: 'date-time', description: 'Fecha de ingreso' })
  joinedAt?: Date | null;

  @ApiProperty({ required: false, nullable: true })
  notes?: string | null;

  @ApiProperty()
  isActive!: boolean;

  @ApiProperty({ format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: Date;
}

/**
 * Respuesta envuelta de `GET /partners`: listado con suma total de participaciones.
 */
export class PartnerListResponseDto {
  @ApiProperty({ type: PartnerResponseDto, isArray: true })
  partners!: PartnerResponseDto[];

  @ApiProperty({ type: Number, description: 'Suma de participaciones de socios activos (0–100)' })
  totalShare!: number;
}
