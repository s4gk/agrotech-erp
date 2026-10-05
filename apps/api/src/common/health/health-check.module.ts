import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { HealthCheckController } from './health-check.controller';
import { ServidorController } from './servidor.controller';

@Module({
  imports: [PrismaModule],
  controllers: [HealthCheckController, ServidorController],
})
export class HealthCheckModule {}
