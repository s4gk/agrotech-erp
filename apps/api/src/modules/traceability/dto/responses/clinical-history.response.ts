import { ApiProperty } from '@nestjs/swagger';
import { AnimalStateResponseDto } from './animal-state.response';
import { TimelineEntryResponseDto } from './timeline-entry.response';

/**
 * Resumen del animal (campos escalares seleccionados del modelo `Animal`)
 * que se incluyen en la historia clínica.
 */
export class ClinicalAnimalSummaryDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ required: false, nullable: true })
  name?: string | null;

  @ApiProperty({ required: false, nullable: true })
  officialTag?: string | null;

  @ApiProperty({ required: false, nullable: true })
  privateTag?: string | null;

  @ApiProperty({ required: false, nullable: true })
  breed?: string | null;

  @ApiProperty()
  sex!: string;

  @ApiProperty({ required: false, nullable: true, format: 'date-time' })
  birthDate?: Date | null;

  @ApiProperty({ format: 'uuid' })
  farmId!: string;
}

/**
 * Forma de respuesta del endpoint GET animals/:id/clinical-history.
 * Combina el resumen del animal, el estado derivado actual, estadísticas de
 * eventos por categoría y la línea temporal reciente (últimos 50 eventos).
 */
export class ClinicalHistoryResponseDto {
  @ApiProperty({ type: () => ClinicalAnimalSummaryDto })
  animal!: ClinicalAnimalSummaryDto;

  @ApiProperty({ type: () => AnimalStateResponseDto })
  derivedState!: AnimalStateResponseDto;

  @ApiProperty({ description: 'Número total de eventos en el log del animal (sequence)' })
  totalEvents!: number;

  @ApiProperty({
    type: Object,
    description: 'Mapa categoría → cantidad de eventos (CICLO_VIDA, SANITARIO, REPRODUCTIVO, PRODUCTIVO, MANEJO)',
  })
  eventsByCategory!: Record<string, number>;

  @ApiProperty({ type: () => TimelineEntryResponseDto, isArray: true })
  timeline!: TimelineEntryResponseDto[];

  @ApiProperty({ required: false, nullable: true, description: 'Cursor de secuencia para la siguiente página del timeline' })
  nextCursor?: number | null;
}
