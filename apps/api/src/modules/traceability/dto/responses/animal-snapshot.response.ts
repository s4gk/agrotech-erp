import { ApiProperty } from '@nestjs/swagger';

/**
 * Forma de respuesta del endpoint POST animals/:id/snapshot.
 * Espeja los campos escalares del modelo Prisma `AnimalSnapshot`.
 * Puede ser null si el animal aún no tiene eventos (sequence = 0).
 */
export class AnimalSnapshotResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  organizationId!: string;

  @ApiProperty({ format: 'uuid' })
  animalId!: string;

  @ApiProperty({ description: 'Número de secuencia al que corresponde este snapshot' })
  sequence!: number;

  @ApiProperty({ type: Object, description: 'Estado derivado serializado del agregado Animal' })
  state!: Record<string, any>;

  @ApiProperty({ description: 'Versión del reductor con que se calculó el estado' })
  reducerVersion!: number;

  @ApiProperty({ format: 'date-time' })
  createdAt!: Date;
}
