import { useMemo, useState } from 'react';
import { Beef, ChevronDown, DollarSign, Droplet, MoreVertical, Plus, Trash2 } from 'lucide-react';
import type { Sale, SaleType } from '@/hooks/useSales';
import type { Farm } from '@/hooks/useFarms';
import { GlassCard, GlassStats, HeroButton, MobileHero, heroMuted } from '@/components/mobile/hero';
import { FilterChips, MIcon, MPill, diaMes } from '@/components/mobile/surfaces';
import { iconActionClass } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn, formatCompactCurrency, formatNumber } from '@/lib/utils';

/**
 * Ventas en el celular (maqueta Ventas.dc.html). Lo que importa en la calle es
 * cuánta plata falta por cobrar y quién debe: eso va en el encabezado. Las
 * cifras del año (ingresos, egresos, margen) siguen en escritorio y en el
 * Panel.
 */

const TIPOS: Record<SaleType, string> = {
  MILK: 'Leche',
  LIVE_CATTLE: 'Carne en pie',
  CARCASS: 'En canal',
  BREEDING_ANIMAL: 'Reproductor',
  OTHER: 'Otra',
};

const porCobrar = (s: Sale) =>
  s.paymentStatus === 'PENDING' || s.paymentStatus === 'PARTIAL'
    ? Math.max(0, Number(s.totalAmount) - Number(s.paidAmount))
    : 0;
const vencida = (s: Sale) => porCobrar(s) > 0 && !!s.dueDate && new Date(s.dueDate) < new Date();

export function VentasHero({
  sales,
  farms,
  farmFilter,
  onFarmFilter,
  onNew,
}: {
  sales: Sale[];
  farms: Farm[];
  farmFilter: string;
  onFarmFilter: (id: string) => void;
  onNew: () => void;
}) {
  const total = sales.reduce((n, s) => n + porCobrar(s), 0);
  const clientes = new Set(sales.filter((s) => porCobrar(s) > 0).map((s) => s.counterpartyId).filter(Boolean)).size;
  const etiqueta = farms.find((f) => f.id === farmFilter)?.name ?? 'Todas las fincas';

  return (
    <MobileHero>
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          {/* La finca se elige aquí arriba: el selector nativo va encima, invisible. */}
          <label className={cn('relative flex h-6 items-center gap-1 text-sm', heroMuted)}>
            <span className="truncate">{etiqueta}</span>
            <ChevronDown className="h-4 w-4 shrink-0" />
            <select
              aria-label="Finca"
              value={farmFilter}
              onChange={(e) => onFarmFilter(e.target.value)}
              className="absolute inset-0 -my-2.5 cursor-pointer opacity-0"
            >
              <option value="">Todas las fincas</option>
              {farms.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </label>
          <h1 className="m-0 text-[26px] font-semibold leading-8 tracking-[-0.02em]">Ventas</h1>
        </div>
        <HeroButton tone="lima" aria-label="Registrar venta" onClick={onNew}>
          <Plus className="h-5 w-5" />
        </HeroButton>
      </div>
      <GlassCard>
        <div>
          <div className={cn('text-sm', heroMuted)}>Por cobrar en estas facturas</div>
          <div className="text-[40px] font-medium leading-[46px] tracking-[-0.03em] tabular-nums">
            {formatCompactCurrency(total)}
          </div>
        </div>
        <GlassStats
          items={[
            { label: 'Vencidas', value: sales.filter(vencida).length, tone: sales.some(vencida) ? 'danger' : undefined },
            { label: 'Abonadas', value: sales.filter((s) => s.paymentStatus === 'PARTIAL').length },
            { label: 'Clientes', value: clientes },
          ]}
        />
      </GlassCard>
    </MobileHero>
  );
}

export function VentasLista({ sales, onDelete }: { sales: Sale[]; onDelete: (s: Sale) => void }) {
  const [tipo, setTipo] = useState<'TODAS' | SaleType>('TODAS');
  // Solo las pastillas de los tipos que hay: «Reproductor» vacío sería ruido.
  const opciones = useMemo(
    () => [
      { value: 'TODAS' as const, label: 'Todas' },
      ...(Object.keys(TIPOS) as SaleType[])
        .filter((t) => sales.some((s) => s.saleType === t))
        .map((t) => ({ value: t, label: TIPOS[t] })),
    ],
    [sales],
  );
  const visibles = tipo === 'TODAS' ? sales : sales.filter((s) => s.saleType === tipo);

  return (
    <div className="flex flex-col gap-3 md:hidden">
      {opciones.length > 2 && <FilterChips label="Tipo de venta" options={opciones} value={tipo} onChange={setTipo} />}
      {visibles.map((s) => {
        const Icon = s.saleType === 'MILK' ? Droplet : s.saleType === 'OTHER' ? DollarSign : Beef;
        const total = Number(s.totalAmount);
        const pagado = Number(s.paidAmount);
        const detalle = [
          s.invoiceNumber,
          diaMes(s.saleDate.slice(0, 10)),
          s.paymentStatus === 'PARTIAL' ? `abonó ${formatCompactCurrency(pagado)}` : `${formatNumber(Number(s.quantity))} ${s.unit}`,
        ]
          .filter(Boolean)
          .join(' · ');
        return (
          <article key={s.id} className="flex items-start gap-3 rounded-[20px] bg-m-card p-3.5 pr-1.5 text-m-ink shadow-m-card">
            <MIcon size={44}>
              <Icon className="h-5 w-5" />
            </MIcon>
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <div className="flex justify-between gap-2">
                <span className="truncate font-semibold">{s.counterparty?.legalName ?? TIPOS[s.saleType]}</span>
                <span className="whitespace-nowrap font-bold tabular-nums">{formatCompactCurrency(total)}</span>
              </div>
              <span className="truncate text-sm text-m-mut">{detalle}</span>
              {s.paymentStatus === 'PARTIAL' && total > 0 ? (
                <span className="block h-1.5 overflow-hidden rounded-full bg-m-bg" aria-label={`Abonado ${Math.round((pagado / total) * 100)} %`}>
                  <span className="block h-1.5 bg-m-lima" style={{ width: `${Math.min(100, (pagado / total) * 100)}%` }} />
                </span>
              ) : (
                <span>
                  {vencida(s) ? (
                    <MPill tone="danger">Vencida el {diaMes(s.dueDate!.slice(0, 10))}</MPill>
                  ) : s.paymentStatus === 'PENDING' ? (
                    <MPill tone="warn">Pendiente</MPill>
                  ) : s.paymentStatus === 'PAID' ? (
                    <MPill tone="ok">Pagada</MPill>
                  ) : (
                    <MPill tone="neutral">Anulada</MPill>
                  )}
                </span>
              )}
            </div>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button type="button" aria-label="Más acciones de la venta" className={cn(iconActionClass, '-my-1.5 text-m-mut')}>
                  <MoreVertical className="h-5 w-5" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => onDelete(s)} className="text-red-600">
                  <Trash2 className="h-4 w-4" />
                  Eliminar venta
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </article>
        );
      })}
    </div>
  );
}
