import { Global, Module } from '@nestjs/common';
import { AuditService } from './audit.service';

/** Global: cualquier módulo puede inyectar AuditService sin re-importarlo. */
@Global()
@Module({
  providers: [AuditService],
  exports: [AuditService],
})
export class AuditModule {}
