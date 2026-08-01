import { ApiProperty } from '@nestjs/swagger';
import { MilkYieldRecordResponseDto } from './milking-session-detail.response';

/**
 * Forma de respuesta del endpoint POST /milk/sessions/:id/records.
 * Devuelve la cantidad de registros creados y el arreglo de entidades persistidas.
 */
export class AddRecordsResponseDto {
  @ApiProperty({ description: 'Número de registros creados' })
  count!: number;

  @ApiProperty({ type: () => MilkYieldRecordResponseDto, isArray: true })
  records!: MilkYieldRecordResponseDto[];
}
