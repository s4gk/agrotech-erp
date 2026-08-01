import { ApiProperty } from '@nestjs/swagger';

/**
 * Forma de respuesta del endpoint GET /milk/farms/:farmId/lactation-status.
 * Resumen de vacas en lactancia vs secas y días en leche promedio.
 */
export class LactationStatusResponseDto {
  @ApiProperty({ description: 'Número de vacas en lactancia activa' })
  lactating!: number;

  @ApiProperty({ description: 'Número de vacas secas (HORRA_SECA)' })
  dry!: number;

  @ApiProperty({ description: 'Días en leche promedio (DIM) del hato en lactancia' })
  avgDim!: number;
}
