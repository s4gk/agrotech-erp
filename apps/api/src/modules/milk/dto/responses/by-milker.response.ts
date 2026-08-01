import { ApiProperty } from '@nestjs/swagger';

/**
 * Forma de respuesta del endpoint GET /milk/farms/:farmId/by-milker.
 * Ranking de producción agregada por ordeñador.
 */
export class ByMilkerResponseDto {
  @ApiProperty({ required: false, nullable: true, format: 'uuid' })
  milkerId?: string | null;

  @ApiProperty({ description: 'Nombre del ordeñador o "Sin asignar"' })
  milkerName!: string;

  @ApiProperty({ type: Number, description: 'Total litros ordeñados' })
  totalLiters!: number;

  @ApiProperty({ description: 'Número de registros individuales' })
  records!: number;

  @ApiProperty({ type: Number, description: 'Promedio de litros por registro' })
  avgPerRecord!: number;
}
