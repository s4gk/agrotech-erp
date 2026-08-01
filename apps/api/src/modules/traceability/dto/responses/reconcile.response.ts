import { ApiProperty } from '@nestjs/swagger';
import { AnimalStateResponseDto } from './animal-state.response';

/**
 * Diferencia encontrada entre el estado derivado y la proyección viva
 * durante la reconciliación.
 */
export class ReconcileDiffDto {
  @ApiProperty({ description: 'Nombre del campo con discrepancia' })
  field!: string;

  @ApiProperty({ type: Object, nullable: true, description: 'Valor calculado por el reductor' })
  derived!: unknown;

  @ApiProperty({ type: Object, nullable: true, description: 'Valor en la tabla de proyección live (animals)' })
  projection!: unknown;
}

/**
 * Forma de respuesta del endpoint GET animals/:id/reconcile.
 * Compara el estado derivado (reductor event-sourcing) con los campos
 * de la proyección viva en la tabla `animals`.
 */
export class ReconcileResponseDto {
  @ApiProperty({ format: 'uuid' })
  animalId!: string;

  @ApiProperty({ description: 'true si el estado derivado coincide con la proyección viva' })
  consistent!: boolean;

  @ApiProperty({ type: () => ReconcileDiffDto, isArray: true })
  diffs!: ReconcileDiffDto[];

  @ApiProperty({ type: () => AnimalStateResponseDto })
  derivedState!: AnimalStateResponseDto;
}
