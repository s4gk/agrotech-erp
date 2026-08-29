import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { PrismaService } from '../../prisma/prisma.service';
import { REDIS_CLIENT } from '../../config/redis.module';
import { EmailService } from '../email/email.service';
import { AuditService } from '../../common/audit/audit.service';
import { StorageService } from '../../common/storage/storage.service';
import { WhatsappAgentModule } from './whatsapp-agent.module';
import { ToolRegistry } from './agent/tool-registry.service';

/**
 * Smoke test de DI: arranca el grafo REAL de WhatsappAgentModule (que importa los
 * 20 módulos de dominio) con Prisma/Redis/Config simulados globalmente. Si algún
 * grupo de herramientas no pudiera resolver su servicio (módulo no importado o
 * servicio no exportado), Nest fallaría aquí al instanciar. Verifica además que
 * el registry agrega el catálogo completo.
 */
@Global()
@Module({
  providers: [
    { provide: PrismaService, useValue: {} },
    { provide: REDIS_CLIENT, useValue: {} },
    { provide: ConfigService, useValue: { get: () => undefined, getOrThrow: () => 'stub' } },
    { provide: EmailService, useValue: {} },
    // AuditService viene de un módulo @Global de la app; aquí se simula igual
    // que Prisma/Redis, porque el test arranca el grafo sin AppModule.
    { provide: AuditService, useValue: { record: async () => undefined } },
    // StorageService también es @Global en la app (fotos de animales y de
    // peritajes); aquí se simula por el mismo motivo que AuditService.
    { provide: StorageService, useValue: { publicPrefix: '/uploads' } },
  ],
  exports: [
    PrismaService,
    REDIS_CLIENT,
    ConfigService,
    EmailService,
    AuditService,
    StorageService,
  ],
})
class GlobalStubsModule {}

describe('WhatsappAgentModule (DI)', () => {
  it('instancia todo el grafo y registra el catálogo completo de herramientas', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [GlobalStubsModule, WhatsappAgentModule],
    }).compile();

    const registry = moduleRef.get(ToolRegistry);
    const names = registry.openaiTools().map((t) => t.function.name);

    // Confirma que herramientas de varios dominios distintos quedaron cableadas.
    expect(names).toEqual(
      expect.arrayContaining([
        'consultar_animal',
        'registrar_pesaje',
        'registrar_vacunacion',
        'registrar_evento_reproductivo',
        'produccion_leche_finca',
        'metricas_lote',
        'registrar_venta',
        'registrar_movimiento_financiero',
        'alertas_pendientes',
        'indicadores_finca',
        'resumen_cartera',
        'registrar_abono',
        'confirmar_compra',
        'estado_resultados',
        'resumen_iva',
        'reporte_vacunacion_ica',
        'confirmar_accion',
        'cancelar_accion',
      ]),
    );
    expect(names.length).toBeGreaterThan(60);

    await moduleRef.close();
  });
});
