import { ApiProperty } from '@nestjs/swagger';
import { RfidTagResponseDto } from './rfid-tag.response';
import { RfidAssignmentResponseDto } from './rfid-assignment.response';

/**
 * Respuesta de `assign()`: objeto `{ tag, assignment }` devuelto tras crear
 * o reutilizar un tag y abrir una asignación activa para un animal.
 */
export class RfidAssignResultDto {
  @ApiProperty({ type: () => RfidTagResponseDto })
  tag!: RfidTagResponseDto;

  @ApiProperty({ type: () => RfidAssignmentResponseDto })
  assignment!: RfidAssignmentResponseDto;
}

/**
 * Respuesta de `remove()`: objeto `{ removed: true }` que confirma que la
 * asignación activa fue cerrada correctamente.
 */
export class RfidRemoveResultDto {
  @ApiProperty({ example: true })
  removed!: boolean;
}

/**
 * Respuesta de `replace()`: objeto `{ oldTagId, newTag, assignment }` devuelto
 * tras cerrar el tag viejo y abrir una nueva asignación con el nuevo tag.
 */
export class RfidReplaceResultDto {
  @ApiProperty({ format: 'uuid', description: 'ID del tag reemplazado (ahora RETIRED)' })
  oldTagId!: string;

  @ApiProperty({ type: () => RfidTagResponseDto })
  newTag!: RfidTagResponseDto;

  @ApiProperty({ type: () => RfidAssignmentResponseDto })
  assignment!: RfidAssignmentResponseDto;
}
