import type { FarmProductionRow, LactationStatus } from '@/hooks/useMilk';
import { useActiveFarm } from '@/components/layout/FarmSwitcher';
import { BigFigure, GlassCard, GlassStats, HeroBar, MobileHero, heroMuted } from '@/components/mobile/hero';
import { MCard, diaMes } from '@/components/mobile/surfaces';
import { parseLocalDate } from '@/lib/dates';
import { cn, formatNumber } from '@/lib/utils';

/**
 * Ordeño en el celular (maqueta Ordeno.dc.html): los litros del último día
 * como cifra protagonista y, debajo, las barras de los últimos 14 días y los
 * últimos días uno por uno. Todo sale de la producción diaria que la página ya
 * pide; aquí solo se presenta.
 */

const corta = (iso: string) => diaMes(iso.slice(0, 10));

function diasDesde(iso: string): number {
  const d = parseLocalDate(iso.slice(0, 10));
  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);
  return Math.round((hoy.getTime() - d.getTime()) / 86_400_000);
}

export function OrdenoHero({ daily, status }: { daily?: FarmProductionRow[]; status?: LactationStatus }) {
  const { farm } = useActiveFarm();
  const dias = daily ?? [];
  const ultimo = dias[dias.length - 1];
  const catorce = dias.slice(-14);
  const promedio = catorce.length ? catorce.reduce((n, d) => n + d.totalLiters, 0) / catorce.length : null;
  const desde = ultimo ? diasDesde(ultimo.period) : null;
  // La tarde puede quedar abierta hasta la noche: un día de margen, como el Panel.
  const atrasado = desde !== null && desde > 1;

  return (
    <MobileHero>
      <HeroBar back="/dashboard" backLabel="Volver al Panel" eyebrow={farm?.name} title="Ordeño" />
      <GlassCard>
        <BigFigure
          value={ultimo ? formatNumber(ultimo.totalLiters, 1) : '—'}
          unit="L"
          aside={
            ultimo ? (
              <>
                <div className={cn('font-semibold', atrasado ? 'text-[#ffd88a]' : 'text-[#c8f0a0]')}>
                  {atrasado ? `Sin ordeños desde el ${corta(ultimo.period)}` : desde === 0 ? 'Hoy' : 'Ayer'}
                </div>
                <div className={heroMuted}>Último día registrado</div>
              </>
            ) : (
              <div className={heroMuted}>Sin ordeños todavía</div>
            )
          }
        />
        <GlassStats
          items={[
            { label: 'Vacas', value: formatNumber(ultimo?.cowsMilked ?? status?.lactating ?? 0) },
            { label: 'Por vaca', value: ultimo ? `${formatNumber(ultimo.avgPerCow, 1)} L` : '—' },
            { label: 'Promedio 14 d', value: promedio == null ? '—' : `${formatNumber(promedio, 1)} L` },
          ]}
        />
      </GlassCard>
    </MobileHero>
  );
}

/** Pestaña «Diario» del celular: barras de 14 días y los últimos días. */
export function DiarioMovil({ daily }: { daily?: FarmProductionRow[] }) {
  const dias = (daily ?? []).slice(-14);
  if (dias.length === 0) return null;
  const max = Math.max(1, ...dias.map((d) => d.totalLiters));
  const min = Math.min(...dias.map((d) => d.totalLiters));
  const primero = dias[0]!;
  const ultimo = dias[dias.length - 1]!;
  const recientes = [...dias].reverse().slice(0, 5);

  return (
    <div className="flex flex-col gap-3.5 md:hidden">
      <MCard className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="m-0 text-lg font-semibold leading-6">Litros por día</h2>
          <span className="text-sm text-m-mut">
            {corta(primero.period)} – {corta(ultimo.period)}
          </span>
        </div>
        <div
          className="flex h-[120px] items-end gap-[5px]"
          role="img"
          aria-label={`Litros por día del ${corta(primero.period)} al ${corta(ultimo.period)}, entre ${formatNumber(min, 1)} y ${formatNumber(max, 1)} litros`}
        >
          {dias.map((d, i) => (
            <span
              key={d.period}
              className={cn('flex-1 rounded-t-md rounded-b-sm', i === dias.length - 1 ? 'bg-[#4f8a2e]' : 'bg-[#cfe6b9]')}
              // Altura mínima de 8 px: un día flojo no debe desaparecer.
              style={{ height: Math.max(8, (d.totalLiters / max) * 112) }}
            />
          ))}
        </div>
        <div className="flex justify-between text-xs text-m-mut">
          <span>{corta(primero.period)}</span>
          <span>
            {corta(ultimo.period)} · {formatNumber(ultimo.totalLiters, 1)} L
          </span>
        </div>
      </MCard>

      <MCard className="px-4 py-1">
        {recientes.map((d) => (
          <div
            key={d.period}
            className="flex h-12 items-center justify-between border-b border-m-bg tabular-nums last:border-b-0"
          >
            <span className="w-20 whitespace-nowrap">{corta(d.period)}</span>
            <span className="text-sm text-m-mut">{d.cowsMilked != null ? `${formatNumber(d.cowsMilked)} vacas` : ''}</span>
            <b className="font-semibold">{formatNumber(d.totalLiters, 1)} L</b>
          </div>
        ))}
      </MCard>
    </div>
  );
}
