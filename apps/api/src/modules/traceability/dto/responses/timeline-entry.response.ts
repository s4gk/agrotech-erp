import { ApiProperty } from '@nestjs/swagger';

/**
 * Forma de respuesta de una entrada de la línea temporal de un animal.
 * Es un objeto calculado (presentación del evento) generado por `event-presenter`.
 * Contiene enriquecimiento semántico: categoría, icono, título y resumen legible.
 */
export class TimelineEntryResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ required: false, nullable: true })
  sequence?: number | null;

  @ApiProperty()
  eventType!: string;

  @ApiProperty({
    enum: ['CICLO_VIDA', 'SANITARIO', 'REPRODUCTIVO', 'PRODUCTIVO', 'MANEJO'],
    description: 'Categoría semántica del evento',
  })
  category!: string;

  @ApiProperty({ description: 'Nombre del icono Lucide asociado al tipo de evento' })
  icon!: string;

  @ApiProperty({ description: 'Título legible del tipo de evento' })
  title!: string;

  @ApiProperty({ description: 'Resumen textual derivado del payload del evento' })
  summary!: string;

  @ApiProperty({ format: 'date-time', description: 'Cuándo ocurrió el evento (occurredAt)' })
  occurredAt!: Date;

  @ApiProperty({ format: 'date-time', description: 'Cuándo fue registrado en el sistema (recordedAt)' })
  recordedAt!: Date;

  @ApiProperty()
  source!: string;

  @ApiProperty({ required: false, nullable: true, format: 'uuid' })
  actorId?: string | null;

  @ApiProperty({ required: false, nullable: true })
  notes?: string | null;

  @ApiProperty({ description: 'true si este evento fue compensado por un EVENT_CORRECTED posterior' })
  corrected!: boolean;

  @ApiProperty({ type: Object, description: 'Payload original del evento' })
  data!: Record<string, any>;
}

/**
 * Forma de respuesta del endpoint GET animals/:id/timeline.
 * Incluye la lista paginada de entradas y el cursor para la siguiente página.
 */
export class TimelineResponseDto {
  @ApiProperty({ type: () => TimelineEntryResponseDto, isArray: true })
  entries!: TimelineEntryResponseDto[];

  @ApiProperty({ required: false, nullable: true, description: 'Cursor de secuencia para la siguiente página' })
  nextCursor?: number | null;
}
