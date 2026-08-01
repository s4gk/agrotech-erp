import { ApiProperty } from '@nestjs/swagger';
import { RfidReadOutcome } from '@agrotech/shared';

/**
 * Forma de respuesta (contrato Swagger) de una ingesta/resolución RFID.
 * Modela el objeto `IngestResult` que devuelven `ingest()` y `resolve()`.
 */
export class RfidIngestResponseDto {
  @ApiProperty({ enum: RfidReadOutcome, description: 'Resultado del pipeline de ingesta' })
  outcome!: RfidReadOutcome;

  @ApiProperty({ required: false, nullable: true, format: 'uuid', description: 'ID del RfidReadEvent creado' })
  readEventId!: string | null;

  @ApiProperty({ required: false, nullable: true, format: 'uuid' })
  animalId!: string | null;

  @ApiProperty({ required: false, nullable: true, format: 'uuid' })
  tagId!: string | null;

  @ApiProperty({ description: 'true si la lectura fue desduplicada (clientReadId o antirrebote)' })
  deduplicated!: boolean;

  @ApiProperty({ type: String, isArray: true, description: 'Efectos secundarios disparados (weight:registered, paddock:io, …)' })
  sideEffects!: string[];
}

/**
 * Resumen de una ingesta por lotes. Modela el objeto que devuelve `ingestBatch()`.
 */
export class RfidBatchIngestResponseDto {
  @ApiProperty({ description: 'Número de lecturas procesadas' })
  processed!: number;

  @ApiProperty({ type: Object, description: 'Conteo de resultados por outcome (ej. { RESOLVED: 5, UNKNOWN_TAG: 1 })' })
  summary!: Record<string, number>;

  @ApiProperty({ type: () => RfidIngestResponseDto, isArray: true })
  results!: RfidIngestResponseDto[];
}
