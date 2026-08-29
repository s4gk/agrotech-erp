import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PeritajesController } from './peritajes.controller';
import { PeritajesService } from './peritajes.service';
import { FileAccessGuard } from '../../common/guards/file-access.guard';

@Module({
  // JwtModule provee el JwtService que usa FileAccessGuard para validar la
  // cookie refresh_token al servir archivos (PII) de peritajes.
  imports: [JwtModule.register({})],
  controllers: [PeritajesController],
  providers: [PeritajesService, FileAccessGuard],
  exports: [PeritajesService],
})
export class PeritajesModule {}
