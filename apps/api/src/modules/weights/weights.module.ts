import { Module } from '@nestjs/common';
import { WeightsService } from './weights.service';
import { WeightsController } from './weights.controller';

@Module({
  providers: [WeightsService],
  controllers: [WeightsController],
  exports: [WeightsService],
})
export class WeightsModule {}
