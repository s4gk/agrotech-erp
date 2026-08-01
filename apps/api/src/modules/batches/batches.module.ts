import { Module } from '@nestjs/common';
import { BatchesController } from './batches.controller';
import { BatchesService } from './batches.service';
import { BatchOperationsService } from './batch-operations.service';
import { BatchMetricsService } from './batch-metrics.service';
import { WeightsModule } from '../weights/weights.module';
import { HealthModule } from '../health/health.module';

@Module({
  imports: [WeightsModule, HealthModule],
  controllers: [BatchesController],
  providers: [BatchesService, BatchOperationsService, BatchMetricsService],
  exports: [BatchesService, BatchMetricsService],
})
export class BatchesModule {}
