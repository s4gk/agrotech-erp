import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { validateEnv } from './config/env.validation';
import { HealthCheckModule } from './common/health/health-check.module';
import { AuditModule } from './common/audit/audit.module';
import { IdempotencyModule } from './common/idempotency/idempotency.module';
import { PrismaModule } from './prisma/prisma.module';
import { RedisModule } from './config/redis.module';
import { StorageModule } from './common/storage/storage.module';
import { EmailModule } from './modules/email/email.module';
import { AuthModule } from './modules/auth/auth.module';
import { OrganizationsModule } from './modules/organizations/organizations.module';
import { FarmsModule } from './modules/farms/farms.module';
import { AnimalsModule } from './modules/animals/animals.module';
import { HealthModule } from './modules/health/health.module';
import { WeightsModule } from './modules/weights/weights.module';
import { ReproductionModule } from './modules/reproduction/reproduction.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { PushModule } from './modules/push/push.module';
import { PaddocksModule } from './modules/paddocks/paddocks.module';
import { SuppliesModule } from './modules/supplies/supplies.module';
import { WorkforceModule } from './modules/workforce/workforce.module';
import { PeopleModule } from './modules/people/people.module';
import { FinanceModule } from './modules/finance/finance.module';
import { CounterpartiesModule } from './modules/counterparties/counterparties.module';
import { SalesModule } from './modules/sales/sales.module';
import { ReceivablesModule } from './modules/receivables/receivables.module';
import { PurchasesModule } from './modules/purchases/purchases.module';
import { ReportsModule } from './modules/reports/reports.module';
import { ComplianceModule } from './modules/compliance/compliance.module';
import { PeritajesModule } from './modules/peritajes/peritajes.module';
import { AnalyticsModule } from './modules/analytics/analytics.module';
import { GeoModule } from './modules/geo/geo.module';
import { GenealogyModule } from './modules/genealogy/genealogy.module';
import { PartnersModule } from './modules/partners/partners.module';
import { MetricsModule } from './modules/metrics/metrics.module';
import { NutritionModule } from './modules/nutrition/nutrition.module';
import { MessagingModule } from './modules/messaging/messaging.module';
import { MilkModule } from './modules/milk/milk.module';
import { BatchesModule } from './modules/batches/batches.module';
import { TraceabilityModule } from './modules/traceability/traceability.module';
import { RfidModule } from './modules/rfid/rfid.module';
import { WhatsappAgentModule } from './modules/whatsapp-agent/whatsapp-agent.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: '../../.env', validate: validateEnv }),
    ScheduleModule.forRoot(),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 100 }]),
    HealthCheckModule,
    PrismaModule,
    AuditModule,
    IdempotencyModule,
    RedisModule,
    StorageModule,
    EmailModule,
    AuthModule,
    OrganizationsModule,
    FarmsModule,
    AnimalsModule,
    HealthModule,
    WeightsModule,
    ReproductionModule,
    NotificationsModule,
    PushModule,
    PaddocksModule,
    SuppliesModule,
    WorkforceModule,
    PeopleModule,
    FinanceModule,
    CounterpartiesModule,
    SalesModule,
    ReceivablesModule,
    PurchasesModule,
    ReportsModule,
    ComplianceModule,
    PeritajesModule,
    AnalyticsModule,
    GeoModule,
    GenealogyModule,
    PartnersModule,
    MetricsModule,
    NutritionModule,
    MessagingModule,
    MilkModule,
    BatchesModule,
    TraceabilityModule,
    RfidModule,
    WhatsappAgentModule,
  ],
  providers: [
    // Rate limiting global (anti brute-force / abuso). El throttler estaba
    // configurado pero nunca enganchado como guard.
    { provide: APP_GUARD, useClass: ThrottlerGuard },
  ],
})
export class AppModule {}
