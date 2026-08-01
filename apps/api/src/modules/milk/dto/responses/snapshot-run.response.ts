import { ApiProperty } from '@nestjs/swagger';

/**
 * Forma de respuesta del endpoint POST /milk/snapshot/run.
 * Devuelve el número de fincas procesadas y la fecha del snapshot.
 */
export class SnapshotRunResponseDto {
  @ApiProperty({ description: 'Número de fincas procesadas' })
  farms!: number;

  @ApiProperty({ description: 'Fecha del snapshot (YYYY-MM-DD)' })
  date!: string;
}
