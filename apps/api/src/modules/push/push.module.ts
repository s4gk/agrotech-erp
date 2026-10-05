import { Module } from '@nestjs/common';
import { DispositivosController } from './dispositivos.controller';
import { PushService } from './push.service';

/** Notificaciones push a la app nativa. Exporta PushService para otros módulos. */
@Module({
  controllers: [DispositivosController],
  providers: [PushService],
  exports: [PushService],
})
export class PushModule {}
