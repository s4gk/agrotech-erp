import { ToolGroup } from '../agent/tool.types';

/**
 * Dominio de permisos al que pertenece cada grupo de herramientas.
 *
 * Se deriva del nombre de la clase (`MilkToolGroup` → `milk`) en vez de
 * declararse en cada grupo: así añadir un grupo nuevo no obliga a tocar este
 * archivo, y un nombre que no siga la convención se detecta en el arranque
 * (cae en `unknown`, que no concede ningún permiso).
 */
const OVERRIDES: Record<string, string> = {
  // Los que no coinciden con su dominio de permisos por nombre.
  PeritajesToolGroup: 'peritajes',
  CounterpartiesToolGroup: 'counterparties',
  ReceivablesToolGroup: 'receivables',
};

export function domainOfGroup(group: ToolGroup): string {
  const cls = group.constructor?.name ?? '';
  if (OVERRIDES[cls]) return OVERRIDES[cls];
  const m = /^([A-Za-z]+?)ToolGroup$/.exec(cls);
  return m ? m[1].toLowerCase() : 'unknown';
}
