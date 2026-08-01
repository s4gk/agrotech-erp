import { Global, Module } from '@nestjs/common';
import { StorageService } from './storage.service';

/** Almacenamiento de archivos disponible globalmente (no requiere importar en cada módulo). */
@Global()
@Module({
  providers: [StorageService],
  exports: [StorageService],
})
export class StorageModule {}
