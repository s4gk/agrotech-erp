import { Module } from '@nestjs/common';
import { RfidController } from './rfid.controller';
import { RfidResolverService } from './services/rfid-resolver.service';
import { RfidAssignmentService } from './services/rfid-assignment.service';
import { RfidIngestService } from './services/rfid-ingest.service';
import { RfidReaderService } from './services/rfid-reader.service';
import { RfidAlertService } from './services/rfid-alert.service';
import { RfidAnalyticsService } from './services/rfid-analytics.service';
import { RfidInventoryService } from './services/rfid-inventory.service';
import { RfidHeartbeatJob } from './jobs/rfid-heartbeat.job';
import {
  RfidAdapterRegistry, ZebraAdapter, GallagherAdapter, AllflexAdapter, DatamarsAdapter, GenericAdapter,
} from './adapters/vendor-adapters';
import { TraceabilityModule } from '../traceability/traceability.module';
import { WeightsModule } from '../weights/weights.module';
import { NotificationsModule } from '../notifications/notifications.module';

@Module({
  imports: [TraceabilityModule, WeightsModule, NotificationsModule],
  controllers: [RfidController],
  providers: [
    RfidResolverService,
    RfidAssignmentService,
    RfidIngestService,
    RfidReaderService,
    RfidAlertService,
    RfidAnalyticsService,
    RfidInventoryService,
    RfidHeartbeatJob,
    RfidAdapterRegistry,
    ZebraAdapter,
    GallagherAdapter,
    AllflexAdapter,
    DatamarsAdapter,
    GenericAdapter,
  ],
  exports: [RfidResolverService, RfidIngestService],
})
export class RfidModule {}
