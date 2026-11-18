import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { SuppliesController } from './supplies.controller';
import { SuppliesService } from './supplies.service';
import { FileAccessGuard } from '../peritajes/guards/file-access.guard';

@Module({
  imports: [JwtModule.register({})],
  controllers: [SuppliesController],
  providers: [SuppliesService, FileAccessGuard],
  exports: [SuppliesService],
})
export class SuppliesModule {}
