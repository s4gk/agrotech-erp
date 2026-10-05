import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, ChevronDown, Clock, Heart, MapPin, Radio, ShieldAlert, Syringe } from 'lucide-react';
import type { Farm } from '@/hooks/useFarms';
import type { Task } from '@/hooks/useWorkforce';
import { useFarmProduction } from '@/hooks/useMilk';
import { usePaddocks } from '@/hooks/usePaddocks';
import { NotificationsMenu } from '@/components/layout/NotificationsMenu';
import { BigFigure, GlassCard, GlassStats, MobileHero, heroMuted } from '@/components/mobile/hero';
import {
  FOTOS,
  FilterChips,
  MCard,
  MIcon,
  MPill,
  MSectionTitle,
  PhotoCard,
  type MPillTone,
} from '@/components/mobile/surfaces';
import { cn, formatNumber } from '@/lib/utils';

/**
 * Cabeza del Panel en el celular (maqueta Main.dc.html): saludo, la tarjeta
 * translúcida con las cabezas de la finca y, debajo, «Requiere decisión» en
 * tarjetas con foto que se filtran con pastillas.
 *
 * No pide nada que el Panel no tenga ya: recibe lo que DashboardPage calculó
 * (tareas, conteos de alertas, superficie) y solo agrega dos lecturas de la
 * finca elegida, potreros y último ordeño, que el Panel de escritorio muestra
 * en otras tarjetas.
 */

type Categoria = 'tareas' | 'salud' | 'repro' | 'rfid';

interface Decision {
  id: string;
  cat: Categoria;
  count: number;
  pill: { label: string; tone: MPillTone };
  title: string;
  subtitle: string;
  to: string;
  image: string;
  icon: React.ComponentType<{ className?: string }>;
}

const CATEGORIAS: { value: Categoria; label: string }[] = [
  { value: 'tareas', label: 'Tareas' },
  { value: 'salud', label: 'Salud' },
  { value: 'repro', label: 'Repro' },
  { value: 'rfid', label: 'RFID' },
];

const fechaCorta = (iso: string) =>
  new Date(iso.length === 10 ? `${iso}T12:00:00` : iso).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' });

function daysUntil(iso: string): number {
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  d.setHours(0, 0, 0, 0);
  return Math.round((d.getTime() - today.getTime()) / 86_400_000);
}

export interface PanelMovilProps {
  greeting: string;
  firstName?: string;
  initials: string;
  farms: Farm[];
  selectedFarmId: string;
  onSelectFarm: (id: string) => void;
  /** Finca de la cabecera: la elegida, o la única si hay una sola. */
  farm?: Farm;
  loading: boolean;
  totalAnimals: number;
  animalDelta: number | null;
  periodHint: string;
  hectares: number | null;
  openTasks: Task[];
  tasksOverdue: number;
  withholdCount: number;
  pregnancyCount: number;
  vaccineCount: number;
  rfidCount: number;
  rfidTitle?: string;
}

export function PanelMovil(p: PanelMovilProps) {
  const farmId = p.farm?.id;
  const { data: paddocks } = usePaddocks(farmId);
  const { data: production } = useFarmProduction(farmId, 'daily');
  const lastMilk = production?.[production.length - 1];
  const [filtro, setFiltro] = useState<'todo' | Categoria>('todo');

  const now = new Date();
  const weekday = now.toLocaleDateString('es-CO', { weekday: 'long' });
  const fecha = `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)} ${now.toLocaleDateString('es-CO', { day: 'numeric', month: 'short' })}`;
  const decisiones = useMemo<Decision[]>(() => {
    const farmLink = (section: string) => (farmId ? `/farms/${farmId}/${section}` : '/farms');
    const list: Decision[] = [];
    const first = p.openTasks[0];
    if (first) {
      const atrasadas = p.tasksOverdue > 0;
      const resto = (atrasadas ? p.tasksOverdue : p.openTasks.length) - 1;
      const cuando = first.dueDate
        ? `${daysUntil(first.dueDate) < 0 ? 'Venció el' : 'Vence el'} ${fechaCorta(first.dueDate)}`
        : 'Sin fecha';
      list.push({
        id: 'tareas',
        cat: 'tareas',
        count: atrasadas ? p.tasksOverdue : p.openTasks.length,
        pill: atrasadas ? { label: 'Tareas atrasadas', tone: 'danger' } : { label: 'Tareas abiertas', tone: 'warn' },
        title: first.title,
        subtitle: resto > 0 ? `${cuando} · y ${resto} ${resto === 1 ? 'tarea' : 'tareas'} más` : cuando,
        to: `/farms/${first.farmId}/tasks`,
        image: FOTOS.potrero,
        icon: Clock,
      });
    }
    if (p.withholdCount > 0)
      list.push({
        id: 'retiros',
        cat: 'salud',
        count: p.withholdCount,
        pill: { label: 'Retiro ICA', tone: 'warn' },
        title: p.withholdCount === 1 ? 'Un animal en retiro' : `${p.withholdCount} animales en retiro`,
        subtitle: 'No vender su leche ni su carne',
        to: '/compliance',
        image: FOTOS.vacas,
        icon: ShieldAlert,
      });
    if (p.vaccineCount > 0)
      list.push({
        id: 'vacunas',
        cat: 'salud',
        count: p.vaccineCount,
        pill: { label: 'Vacunas', tone: 'warn' },
        title: 'Vacunaciones pendientes',
        subtitle: 'Dosis por aplicar',
        to: farmLink('health'),
        image: FOTOS.vacas,
        icon: Syringe,
      });
    if (p.pregnancyCount > 0)
      list.push({
        id: 'prenez',
        cat: 'repro',
        count: p.pregnancyCount,
        pill: { label: 'Reproducción', tone: 'ok' },
        title: 'Preñeces por confirmar',
        subtitle: 'Diagnóstico pendiente',
        to: farmLink('reproduction'),
        image: FOTOS.vacas,
        icon: Heart,
      });
    if (p.rfidCount > 0)
      list.push({
        id: 'rfid',
        cat: 'rfid',
        count: p.rfidCount,
        pill: { label: 'RFID', tone: 'neutral' },
        title: p.rfidTitle ?? 'Alertas de chapetas',
        subtitle: 'Revisar en el tablero RFID',
        to: farmLink('rfid'),
        image: FOTOS.casa,
        icon: Radio,
      });
    return list;
  }, [p.openTasks, p.tasksOverdue, p.withholdCount, p.vaccineCount, p.pregnancyCount, p.rfidCount, p.rfidTitle, farmId]);

  const visibles = filtro === 'todo' ? decisiones : decisiones.filter((d) => d.cat === filtro);
  // Las dos primeras van con foto, en fila que se desliza; el resto, en renglón.
  const conFoto = visibles.slice(0, 2);
  const enFila = visibles.slice(2);
  const chips = [
    { value: 'todo' as const, label: 'Todo', count: decisiones.length },
    ...CATEGORIAS.filter((c) => decisiones.some((d) => d.cat === c.value)),
  ];

  const stats = [
    {
      label: 'Superficie',
      value: (p.farm ? p.farm.hectares : p.hectares) ? `${formatNumber((p.farm ? p.farm.hectares : p.hectares) ?? 0, 1)} ha` : '—',
    },
    p.farm
      ? { label: 'Potreros', value: paddocks ? formatNumber(paddocks.length) : '—' }
      : { label: 'Fincas', value: formatNumber(p.farms.length) },
    {
      label: 'Último ordeño',
      value: lastMilk ? `${formatNumber(lastMilk.totalLiters, 1)} L` : '—',
    },
  ];

  const farmLabel = p.farms.find((f) => f.id === p.selectedFarmId)?.name ?? 'Todas las fincas';

  return (
    <div className="mb-6 flex flex-col md:hidden">
      <MobileHero>
        <div className="flex items-center gap-3">
          <Link
            to="/mas"
            aria-label="Mi cuenta y menú"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 border-white/35 bg-m-hoja font-bold text-m-noche"
          >
            {p.initials}
          </Link>
          <div className="min-w-0 flex-1">
            <div className={cn('truncate text-sm', heroMuted)}>Hola{p.firstName ? `, ${p.firstName}` : ''}</div>
            <div className="text-xl font-semibold leading-[26px]">{p.greeting}</div>
          </div>
          <NotificationsMenu tone="hero" />
        </div>

        <GlassCard>
          <div className="flex items-center justify-between gap-2">
            {/* El selector nativo, invisible encima: en el celular abre la
                rueda del sistema, que es más cómoda que un menú propio. */}
            <label className="relative flex min-h-11 min-w-0 items-center gap-2 text-[15px] font-medium">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/[0.12]">
                <MapPin className="h-4 w-4" />
              </span>
              <span className="truncate">{farmLabel}</span>
              <ChevronDown className="h-4 w-4 shrink-0 opacity-70" />
              <select
                aria-label="Cambiar de finca"
                value={p.selectedFarmId}
                onChange={(e) => p.onSelectFarm(e.target.value)}
                className="absolute inset-0 cursor-pointer opacity-0"
              >
                <option value="">Todas las fincas</option>
                {p.farms.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </label>
            {/* El Panel se vuelve a pedir solo cada minuto. */}
            <MPill className="bg-m-claro/[0.16] text-[#c8f0a0]">
              <span className="h-[7px] w-[7px] rounded-full bg-m-claro" />
              En vivo
            </MPill>
          </div>

          <BigFigure
            value={p.loading ? '—' : formatNumber(p.totalAnimals)}
            unit="animales"
            aside={
              <>
                {p.animalDelta !== null && p.animalDelta !== 0 && (
                  <div className={cn('font-semibold', p.animalDelta > 0 ? 'text-[#c8f0a0]' : 'text-[#ffb4a8]')}>
                    {p.animalDelta > 0 ? '+' : '−'}
                    {formatNumber(Math.abs(p.animalDelta))} {p.periodHint}
                  </div>
                )}
                <div className={cn('truncate', heroMuted)}>
                  {fecha}
                  {p.farm?.municipality ? ` · ${p.farm.municipality}` : ''}
                </div>
              </>
            }
          />

          <GlassStats items={stats} />
        </GlassCard>
      </MobileHero>

      <section className="flex flex-col gap-3.5" aria-label="Requiere decisión">
        <MSectionTitle to={farmId ? `/farms/${farmId}/tasks` : p.openTasks[0] ? `/farms/${p.openTasks[0].farmId}/tasks` : undefined}>
          Requiere decisión
        </MSectionTitle>

        {decisiones.length === 0 ? (
          <MCard className="flex items-center gap-3">
            <MIcon>
              <CheckCircle2 className="h-5 w-5" />
            </MIcon>
            <span>
              <span className="block font-semibold">Todo al día</span>
              <span className="text-sm text-m-mut">No hay tareas ni alertas por decidir</span>
            </span>
          </MCard>
        ) : (
          <>
            {chips.length > 2 && (
              <FilterChips label="Filtrar decisiones" options={chips} value={filtro} onChange={setFiltro} />
            )}
            <div className="-mr-4 flex gap-3 overflow-x-auto pb-1 pr-4 scrollbar-none">
              {conFoto.map((d) => (
                <PhotoCard
                  key={d.id}
                  to={d.to}
                  image={d.image}
                  count={d.count}
                  pill={d.pill}
                  title={d.title}
                  subtitle={d.subtitle}
                />
              ))}
            </div>
            {enFila.map((d) => (
              <Link
                key={d.id}
                to={d.to}
                className="flex items-center gap-3 rounded-[20px] bg-m-card px-3.5 py-3 text-m-ink shadow-m-card"
              >
                <MIcon>
                  <d.icon className="h-5 w-5" />
                </MIcon>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{d.title}</span>
                  <span className="block truncate text-sm text-m-mut">{d.subtitle}</span>
                </span>
                <MPill tone="neutral" className="tabular-nums">
                  {formatNumber(d.count)}
                </MPill>
              </Link>
            ))}
          </>
        )}
      </section>
    </div>
  );
}
