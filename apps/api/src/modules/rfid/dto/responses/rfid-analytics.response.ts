import { ApiProperty } from '@nestjs/swagger';
import { RfidReaderStatus } from '@agrotech/shared';

/**
 * Respuesta de `summary()`: contadores globales del módulo RFID para la
 * organización (tags activos, lectores, alertas abiertas, lecturas 24h).
 */
export class RfidSummaryResponseDto {
  @ApiProperty({ description: 'Tags en estado ACTIVE' })
  activeTags!: number;

  @ApiProperty({ description: 'Lectores con isActive = true' })
  readers!: number;

  @ApiProperty({ description: 'Lectores en estado ONLINE' })
  readersOnline!: number;

  @ApiProperty({ description: 'Alertas sin resolvedAt (abiertas)' })
  openAlerts!: number;

  @ApiProperty({ description: 'Lecturas registradas en las últimas 24 horas' })
  reads24h!: number;
}

/**
 * Elemento de la serie temporal `readsPerDay()`: un día y su conteo de lecturas.
 */
export class RfidReadsPerDayItemDto {
  @ApiProperty({ description: 'Fecha en formato YYYY-MM-DD' })
  day!: string;

  @ApiProperty()
  count!: number;
}

/**
 * Elemento de `readsPerReader()`: lector con su nombre, estado y conteo de lecturas.
 */
export class RfidReadsPerReaderItemDto {
  @ApiProperty({ required: false, nullable: true, format: 'uuid' })
  readerId!: string | null;

  @ApiProperty({ description: 'Nombre del lector o "Sin lector" si readerId es null' })
  readerName!: string;

  @ApiProperty({ required: false, nullable: true, enum: RfidReaderStatus })
  status!: RfidReaderStatus | null;

  @ApiProperty()
  count!: number;
}

/**
 * Elemento de `mostDetected()`: animal más detectado con etiqueta y conteo.
 */
export class RfidMostDetectedItemDto {
  @ApiProperty({ required: false, nullable: true, format: 'uuid' })
  animalId!: string | null;

  @ApiProperty({ description: 'Nombre del animal, tag oficial o animalId como fallback' })
  label!: string;

  @ApiProperty()
  reads!: number;
}

/**
 * Elemento de `missingAnimals()`: animal activo sin lectura reciente y fecha
 * de última detección (null si nunca fue detectado).
 */
export class RfidMissingAnimalItemDto {
  @ApiProperty({ format: 'uuid' })
  animalId!: string;

  @ApiProperty({ required: false, nullable: true, format: 'date-time', description: 'Última lectura RFID; null si jamás fue detectado' })
  lastSeen!: Date | null;
}
