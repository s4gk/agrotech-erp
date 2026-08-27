import { Module } from '@nestjs/common';

// Transporte / piezas existentes del agente.
import { MessagingModule } from '../messaging/messaging.module';
import { WhatsappAgentController } from './whatsapp-agent.controller';
import { WhatsappAgentService } from './whatsapp-agent.service';
import { IdentityResolverService } from './identity-resolver.service';
import { AudioProcessorService } from './audio-processor.service';

// Núcleo del agente conversacional.
import { ChatbotService } from './agent/chatbot.service';
import { ChatbotAdminController } from './admin/chatbot-admin.controller';
import { ChatbotAdminService } from './admin/chatbot-admin.service';
import { ConversationStore } from './agent/conversation.store';
import { PendingActionStore } from './agent/pending-action.store';
import { BotResolvers } from './agent/bot-resolvers';
import { ToolRegistry } from './agent/tool-registry.service';

// Motor del agente (@s4gk/wa-agent) y sus piezas de infraestructura.
import { AgroAgentService } from './engine/agro-agent.service';
import { RedisSessionStore } from './engine/redis-session.store';
import { RedisBudgetProvider } from './engine/redis-budget.provider';
import { WaMediaService } from './engine/wa-media.service';
import { WaMediaController } from './engine/wa-media.controller';
import { TOOL_GROUP, ToolGroup } from './agent/tool.types';

// Módulos de dominio cuyos servicios envuelven las herramientas.
import { AnimalsModule } from '../animals/animals.module';
import { WeightsModule } from '../weights/weights.module';
import { HealthModule } from '../health/health.module';
import { ReproductionModule } from '../reproduction/reproduction.module';
import { MilkModule } from '../milk/milk.module';
import { BatchesModule } from '../batches/batches.module';
import { PaddocksModule } from '../paddocks/paddocks.module';
import { SalesModule } from '../sales/sales.module';
import { FinanceModule } from '../finance/finance.module';
import { SuppliesModule } from '../supplies/supplies.module';
import { WorkforceModule } from '../workforce/workforce.module';
import { CounterpartiesModule } from '../counterparties/counterparties.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { AnalyticsModule } from '../analytics/analytics.module';
import { GenealogyModule } from '../genealogy/genealogy.module';
import { NutritionModule } from '../nutrition/nutrition.module';
import { ReceivablesModule } from '../receivables/receivables.module';
import { PurchasesModule } from '../purchases/purchases.module';
import { ReportsModule } from '../reports/reports.module';
import { ComplianceModule } from '../compliance/compliance.module';

// Grupos de herramientas (uno por dominio).
import { AnimalsToolGroup } from './agent/tools/animals.tools';
import { WeightsToolGroup } from './agent/tools/weights.tools';
import { HealthToolGroup } from './agent/tools/health.tools';
import { ReproductionToolGroup } from './agent/tools/reproduction.tools';
import { MilkToolGroup } from './agent/tools/milk.tools';
import { BatchesToolGroup } from './agent/tools/batches.tools';
import { PaddocksToolGroup } from './agent/tools/paddocks.tools';
import { SalesToolGroup } from './agent/tools/sales.tools';
import { FinanceToolGroup } from './agent/tools/finance.tools';
import { SuppliesToolGroup } from './agent/tools/supplies.tools';
import { WorkforceToolGroup } from './agent/tools/workforce.tools';
import { CounterpartiesToolGroup } from './agent/tools/counterparties.tools';
import { NotificationsToolGroup } from './agent/tools/notifications.tools';
import { AnalyticsToolGroup } from './agent/tools/analytics.tools';
import { GenealogyToolGroup } from './agent/tools/genealogy.tools';
import { NutritionToolGroup } from './agent/tools/nutrition.tools';
import { ReceivablesToolGroup } from './agent/tools/receivables.tools';
import { PurchasesToolGroup } from './agent/tools/purchases.tools';
import { ReportsToolGroup } from './agent/tools/reports.tools';
import { ComplianceToolGroup } from './agent/tools/compliance.tools';

/** Todos los grupos de herramientas, en el orden en que se exponen al LLM. */
const TOOL_GROUPS = [
  AnimalsToolGroup,
  WeightsToolGroup,
  HealthToolGroup,
  ReproductionToolGroup,
  MilkToolGroup,
  BatchesToolGroup,
  PaddocksToolGroup,
  SalesToolGroup,
  FinanceToolGroup,
  SuppliesToolGroup,
  WorkforceToolGroup,
  CounterpartiesToolGroup,
  NotificationsToolGroup,
  AnalyticsToolGroup,
  GenealogyToolGroup,
  NutritionToolGroup,
  ReceivablesToolGroup,
  PurchasesToolGroup,
  ReportsToolGroup,
  ComplianceToolGroup,
];

/**
 * Agente conversacional de WhatsApp para operar TODO el ERP.
 *
 * Compone por DI los servicios de cada dominio (vía sus módulos) en un catálogo
 * de herramientas que el LLM invoca con function-calling. El webhook de Twilio y
 * la resolución de identidad se reutilizan del agente de voz previo.
 */
@Module({
  imports: [
    MessagingModule,
    AnimalsModule,
    WeightsModule,
    HealthModule,
    ReproductionModule,
    MilkModule,
    BatchesModule,
    PaddocksModule,
    SalesModule,
    FinanceModule,
    SuppliesModule,
    WorkforceModule,
    CounterpartiesModule,
    NotificationsModule,
    AnalyticsModule,
    GenealogyModule,
    NutritionModule,
    ReceivablesModule,
    PurchasesModule,
    ReportsModule,
    ComplianceModule,
  ],
  controllers: [WhatsappAgentController, ChatbotAdminController, WaMediaController],
  providers: [
    // Transporte e identidad.
    WhatsappAgentService,
    IdentityResolverService,
    AudioProcessorService,
    // Administración (estado + vinculación de teléfonos).
    ChatbotAdminService,
    // Motor del agente sobre @s4gk/wa-agent.
    AgroAgentService,
    RedisSessionStore,
    RedisBudgetProvider,
    WaMediaService,
    // Núcleo legado: se conserva mientras el motor nuevo se verifica en producción.
    ChatbotService,
    ConversationStore,
    PendingActionStore,
    BotResolvers,
    ToolRegistry,
    // Grupos de herramientas + colección bajo el token multi-inject.
    ...TOOL_GROUPS,
    {
      provide: TOOL_GROUP,
      useFactory: (...groups: ToolGroup[]) => groups,
      inject: TOOL_GROUPS,
    },
  ],
})
export class WhatsappAgentModule {}
