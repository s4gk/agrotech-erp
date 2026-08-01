import { ApiProperty } from '@nestjs/swagger';

/**
 * Detalle de un eslabón roto en la cadena de hash del log de eventos.
 * Incluye la posición (sequence) y la causa de la ruptura.
 */
export class BrokenChainLinkDto {
  @ApiProperty({ description: 'Número de secuencia del evento con problema' })
  sequence!: number;

  @ApiProperty({
    enum: ['contenido alterado (hash no coincide)', 'encadenamiento roto (prev_hash)'],
    description: 'Descripción del tipo de falla detectada',
  })
  reason!: string;
}

/**
 * Forma de respuesta del endpoint GET animals/:id/verify-chain.
 * Reporta el resultado de la verificación de integridad (tamper-evidence)
 * de la cadena SHA-256 del log append-only.
 */
export class VerifyChainResponseDto {
  @ApiProperty({ format: 'uuid' })
  animalId!: string;

  @ApiProperty({ description: 'Cantidad total de eventos verificados' })
  events!: number;

  @ApiProperty({ description: 'true si ningún evento fue alterado ni hay encadenamientos rotos' })
  intact!: boolean;

  @ApiProperty({ type: () => BrokenChainLinkDto, isArray: true })
  broken!: BrokenChainLinkDto[];
}
