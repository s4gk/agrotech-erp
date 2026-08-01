import { ApiProperty } from '@nestjs/swagger';
import { AnimalEventResponseDto } from './animal-event.response';

/**
 * Forma de respuesta del endpoint POST /traceability/events (append + deduplicación).
 * Incluye el evento persistido y una bandera que indica si fue deduplicado por
 * idempotencyKey (ya existía en el log).
 */
export class AppendResultResponseDto {
  @ApiProperty({ type: () => AnimalEventResponseDto })
  event!: AnimalEventResponseDto;

  @ApiProperty({ description: 'true si el evento ya existía (idempotencyKey duplicada)' })
  deduplicated!: boolean;
}
