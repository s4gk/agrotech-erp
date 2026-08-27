import { AnimalsToolGroup } from './tools/animals.tools';
import { WeightsToolGroup } from './tools/weights.tools';
import { HealthToolGroup } from './tools/health.tools';
import { ReproductionToolGroup } from './tools/reproduction.tools';
import { MilkToolGroup } from './tools/milk.tools';
import { BatchesToolGroup } from './tools/batches.tools';
import { PaddocksToolGroup } from './tools/paddocks.tools';
import { SalesToolGroup } from './tools/sales.tools';
import { FinanceToolGroup } from './tools/finance.tools';
import { SuppliesToolGroup } from './tools/supplies.tools';
import { WorkforceToolGroup } from './tools/workforce.tools';
import { CounterpartiesToolGroup } from './tools/counterparties.tools';
import { NotificationsToolGroup } from './tools/notifications.tools';
import { AnalyticsToolGroup } from './tools/analytics.tools';
import { GenealogyToolGroup } from './tools/genealogy.tools';
import { NutritionToolGroup } from './tools/nutrition.tools';
import { ReceivablesToolGroup } from './tools/receivables.tools';
import { PurchasesToolGroup } from './tools/purchases.tools';
import { ReportsToolGroup } from './tools/reports.tools';
import { ComplianceToolGroup } from './tools/compliance.tools';
import { ToolGroup } from './tool.types';

/**
 * Valida el catálogo COMPLETO de herramientas sin DI ni servicios reales: cada
 * grupo se instancia con stubs y se inspecciona su contrato (nombres únicos,
 * descripciones y JSON Schema bien formados). Es la red de seguridad ante
 * herramientas mal declaradas que romperían el function-calling del LLM.
 */
describe('Catálogo de herramientas del chatbot', () => {
  // Cada grupo recibe sus servicios como stub vacío: tools() es declarativo y
  // no invoca a los servicios, así que basta con `{}` casteado.
  const s = {} as any;
  const groups: ToolGroup[] = [
    new AnimalsToolGroup(s),
    new WeightsToolGroup(s),
    new HealthToolGroup(s),
    new ReproductionToolGroup(s),
    new MilkToolGroup(s, s),
    new BatchesToolGroup(s, s),
    new PaddocksToolGroup(s),
    new SalesToolGroup(s),
    new FinanceToolGroup(s),
    new SuppliesToolGroup(s),
    new WorkforceToolGroup(s),
    new CounterpartiesToolGroup(s),
    new NotificationsToolGroup(s),
    new AnalyticsToolGroup(s),
    new GenealogyToolGroup(s),
    new NutritionToolGroup(s),
    new ReceivablesToolGroup(s),
    new PurchasesToolGroup(s),
    new ReportsToolGroup(s, s),
    new ComplianceToolGroup(s),
  ];

  const allTools = groups.flatMap((g) => g.tools());

  it('cubre los 20 dominios y expone un catálogo amplio (>60 herramientas)', () => {
    expect(groups).toHaveLength(20);
    expect(allTools.length).toBeGreaterThan(60);
  });

  it('cubre el bloque financiero-comercial (cartera, compras, reportes, IVA)', () => {
    const names = allTools.map((t) => t.name);
    expect(names).toEqual(
      expect.arrayContaining([
        'resumen_cartera',
        'cartera_por_edades',
        'estado_cuenta_tercero',
        'registrar_abono',
        'registrar_compra',
        'confirmar_compra',
        'estado_resultados',
        'kardex_insumo',
        'resumen_iva',
      ]),
    );
  });

  it('todos los nombres son únicos', () => {
    const names = allTools.map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it('cada herramienta tiene nombre, descripción y parámetros tipo object', () => {
    for (const t of allTools) {
      expect(t.name).toMatch(/^[a-z_]+$/);
      expect(t.description.length).toBeGreaterThan(10);
      expect((t.parameters as any).type).toBe('object');
      expect(typeof t.handler).toBe('function');
    }
  });

  it('los "required" declarados existen como properties', () => {
    for (const t of allTools) {
      const p = t.parameters as any;
      const required: string[] = p.required ?? [];
      for (const key of required) {
        expect(p.properties?.[key]).toBeDefined();
      }
    }
  });
});
