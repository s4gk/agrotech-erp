import { ApiProperty } from '@nestjs/swagger';
import { RfidReaderStatus } from '@agrotech/shared';

/**
 * Respuesta del heartbeat de un lector RFID. Modela el objeto
 * `{ ok: true, status: RfidReaderStatus.ONLINE }` que devuelve `heartbeat()`.
 */
export class RfidHeartbeatResponseDto {
  @ApiProperty({ example: true })
  ok!: boolean;

  @ApiProperty({ enum: RfidReaderStatus })
  status!: RfidReaderStatus;
}
