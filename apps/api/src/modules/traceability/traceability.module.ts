import { Module } from '@nestjs/common';
import { TraceabilityController } from './traceability.controller';
import { TraceabilityService } from './traceability.service';
import { EventStoreService } from './event-store.service';

@Module({
  controllers: [TraceabilityController],
  providers: [TraceabilityService, EventStoreService],
  exports: [EventStoreService],
})
export class TraceabilityModule {}
