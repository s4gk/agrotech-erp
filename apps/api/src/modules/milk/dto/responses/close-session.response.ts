import { ApiProperty } from '@nestjs/swagger';

/**
 * Forma de respuesta del endpoint POST /milk/sessions/:id/close.
 * Contiene el resumen del cierre: totales y número de lactancias recalculadas.
 */
export class CloseSessionResponseDto {
  @ApiProperty({ format: 'uuid' })
  sessionId!: string;

  @ApiProperty({ type: Number, description: 'Total litros de la sesión' })
  totalLiters!: number;

  @ApiProperty({ description: 'Número de vacas ordeñadas' })
  cowsMilked!: number;

  @ApiProperty({ description: 'Número de lactancias recalculadas' })
  lactationsRecomputed!: number;
}
