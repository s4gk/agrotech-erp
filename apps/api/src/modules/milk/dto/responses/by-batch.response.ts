import { ApiProperty } from '@nestjs/swagger';

/**
 * Forma de respuesta del endpoint GET /milk/farms/:farmId/by-batch.
 * Producción acumulada agrupada por lote de ordeño (tipo MILKING).
 */
export class ByBatchResponseDto {
  @ApiProperty({ format: 'uuid' })
  batchId!: string;

  @ApiProperty()
  code!: string;

  @ApiProperty({ required: false, nullable: true })
  name?: string | null;

  @ApiProperty({ type: Number, description: 'Total litros del lote' })
  totalLiters!: number;

  @ApiProperty({ description: 'Número de vacas distintas con producción' })
  cows!: number;
}
