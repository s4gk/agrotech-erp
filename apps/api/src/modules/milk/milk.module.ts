import { Module } from '@nestjs/common';
import { MilkController } from './milk.controller';
import { MilkService } from './milk.service';
import { LactationService } from './lactation.service';
import { QualityService } from './quality.service';
import { PricingService } from './pricing.service';
import { MilkSnapshotService } from './milk-snapshot.service';

@Module({
  controllers: [MilkController],
  providers: [MilkService, LactationService, QualityService, PricingService, MilkSnapshotService],
  exports: [MilkService, LactationService, PricingService],
})
export class MilkModule {}
