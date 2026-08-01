import { ApiProperty } from '@nestjs/swagger';
import { PageMetaDto } from '../../../../common/pagination/page-meta.dto';

/**
 * Forma de respuesta (contrato Swagger) de un trabajador. Espeja los campos
 * escalares del modelo Prisma `Worker`. Documenta /api/docs; NO altera el runtime
 * (los endpoints devuelven la entidad Prisma directamente).
 */
export class WorkerResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  organizationId!: string;

  @ApiProperty({ required: false, nullable: true, format: 'uuid' })
  farmId?: string | null;

  @ApiProperty()
  fullName!: string;

  @ApiProperty({ required: false, nullable: true })
  documentNumber?: string | null;

  @ApiProperty({ required: false, nullable: true })
  role?: string | null;

  @ApiProperty({ required: false, nullable: true })
  phone?: string | null;

  @ApiProperty({ required: false, nullable: true, type: Number, description: 'Salario base (decimal)' })
  baseSalary?: number | null;

  @ApiProperty({ required: false, nullable: true, format: 'date-time' })
  hireDate?: Date | null;

  @ApiProperty()
  isActive!: boolean;

  @ApiProperty({ format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: Date;
}

/** Sobre paginado `{ data, meta }` del listado de trabajadores. */
export class PaginatedWorkerResponseDto {
  @ApiProperty({ type: () => WorkerResponseDto, isArray: true })
  data!: WorkerResponseDto[];

  @ApiProperty({ type: () => PageMetaDto })
  meta!: PageMetaDto;
}
