import { Module } from '@nestjs/common';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';
import { AlertsGenerator } from './alerts.generator';
import { MilkBatchAlertsGenerator } from './milk-batch-alerts.generator';

@Module({
  controllers: [NotificationsController],
  providers: [NotificationsService, AlertsGenerator, MilkBatchAlertsGenerator],
  exports: [NotificationsService, AlertsGenerator, MilkBatchAlertsGenerator],
})
export class NotificationsModule {}
