import { ApiProperty } from '@nestjs/swagger';
import { LactationResponseDto } from './lactation.response';
import { MilkDailyByAnimalResponseDto } from './milk-daily.response';

/**
 * Forma de respuesta del endpoint GET /milk/animals/:animalId/history.
 * Combina el historial diario de producción y la lista de lactancias del animal.
 */
export class AnimalHistoryResponseDto {
  @ApiProperty({ type: () => MilkDailyByAnimalResponseDto, isArray: true })
  daily!: MilkDailyByAnimalResponseDto[];

  @ApiProperty({ type: () => LactationResponseDto, isArray: true })
  lactations!: LactationResponseDto[];
}
