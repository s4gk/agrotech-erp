import { ApiProperty } from '@nestjs/swagger';
import { WorkLogKind } from '@prisma/client';

/**
 * Subforma embebida: referencia compacta del trabajador que incluye
 * la relación `worker` en los jornales listados.
 */
export class WorkLogWorkerRefDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  fullName!: string;
}

/**
 * Forma de respuesta (contrato Swagger) de un jornal de trabajo. Espeja los
 * campos escalares del modelo Prisma `WorkLog` e incluye la relación `worker`
 * que inyecta `listWorkLogs`. Documenta /api/docs; NO altera el runtime.
 */
export class WorkLogResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  organizationId!: string;

  @ApiProperty({ format: 'uuid' })
  workerId!: string;

  @ApiProperty({ format: 'date-time', description: 'Fecha de trabajo (DATE)' })
  workDate!: Date;

  @ApiProperty({ type: Number, description: 'Horas trabajadas (decimal)' })
  hours!: number;

  @ApiProperty({ enum: WorkLogKind })
  kind!: WorkLogKind;

  @ApiProperty({ required: false, nullable: true })
  notes?: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ type: () => WorkLogWorkerRefDto, required: false, nullable: true })
  worker?: WorkLogWorkerRefDto | null;
}
