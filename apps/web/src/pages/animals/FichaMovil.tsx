import { Link } from 'react-router-dom';
import { ArrowLeft, History, MapPin, Milk, MoreVertical, Pencil, Scale, Stethoscope, Syringe, Heart, Trash2 } from 'lucide-react';
import type { AnimalDetail } from '@/types/animal.types';
import { EVENT_TYPE_LABELS } from '@/types/animal.types';
import type { QuickActionId } from '@/components/quick/QuickRecordSheet';
import { animalGmd, animalTag, animalWeightKg, formatAge, isLactating, meatWithhold, milkWithhold } from '@/lib/animals';
import { parseLocalDate } from '@/lib/dates';
import { cn, formatNumber } from '@/lib/utils';
import { useRegisterHero } from '@/components/mobile/mobile-chrome';
import { HeroLink, heroButtonClass } from '@/components/mobile/hero';
import { FOTOS, MCard, MPill } from '@/components/mobile/surfaces';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

/**
 * Ficha del animal en el celular (maqueta Ficha.dc.html): foto arriba a todo
 * lo ancho con el nombre encima, tarjeta de tres datos montada sobre la curva
 * y los cuatro registros del día en botones redondos.
 *
 * Sin foto propia del animal se usa la de vacas en el potrero: el encabezado
 * es de foto por diseño y un hueco gris lo rompería. La foto propia se sigue
 * poniendo y cambiando desde «Datos».
 */

const fechaCorta = (iso: string) =>
  parseLocalDate(iso).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' });

export function FichaHero({
  animal,
  farmId,
  statusLabel,
  onAction,
  onTransfer,
  onExit,
}: {
  animal: AnimalDetail;
  farmId: string;
  statusLabel: string | null;
  onAction: (id: QuickActionId) => void;
  onTransfer: () => void;
  onExit: () => void;
}) {
  useRegisterHero();
  const tag = animalTag(animal);
  const foto = animal.photos?.find((p) => p.isPrimary) ?? animal.photos?.[0];
  const peso = animalWeightKg(animal);
  const gmd = animalGmd(animal);
  const hembra = animal.sex === 'FEMALE';

  // Cuatro botones como en la maqueta. El ordeño va en lima y solo si la vaca
  // está en ordeño; a un macho le tocan tratar y trasladar.
  const acciones: { label: string; icon: React.ComponentType<{ className?: string }>; run: () => void; lima?: boolean }[] = [
    { label: 'Pesar', icon: Scale, run: () => onAction('weight') },
    { label: 'Vacunar', icon: Syringe, run: () => onAction('vaccine') },
    isLactating(animal)
      ? { label: 'Ordeño', icon: Milk, run: () => onAction('milk'), lima: true }
      : { label: 'Tratar', icon: Stethoscope, run: () => onAction('treatment') },
    hembra
      ? { label: 'Celo', icon: Heart, run: () => onAction('heat') }
      : { label: 'Trasladar', icon: MapPin, run: onTransfer },
  ];

  return (
    <div className="mb-4 flex flex-col gap-3.5 md:hidden">
      <header className="relative -mx-4 -mt-4 h-[290px] overflow-hidden rounded-b-[28px] bg-m-noche">
        <img
          src={foto?.url ?? FOTOS.vacas}
          alt={foto ? `Foto de ${tag}` : ''}
          className="absolute inset-0 h-full w-full object-cover"
        />
        <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(20,32,15,.35)_0%,rgba(20,32,15,0)_35%,rgba(26,42,21,.92)_100%)]" />
        <div className="absolute inset-x-4 top-4 flex justify-between">
          <HeroLink to={`/farms/${farmId}/animals`} tone="sombra" aria-label="Volver a Animales">
            <ArrowLeft className="h-5 w-5" />
          </HeroLink>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" className={heroButtonClass('sombra')} aria-label="Más acciones">
                <MoreVertical className="h-5 w-5" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuItem asChild>
                <Link to={`/farms/${farmId}/animals/${animal.id}/timeline`}>
                  <History className="h-4 w-4" />
                  Historia clínica
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link to={`/farms/${farmId}/animals/${animal.id}/edit`}>
                  <Pencil className="h-4 w-4" />
                  Editar
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={onTransfer}>
                <MapPin className="h-4 w-4" />
                Trasladar de potrero
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={onExit} className="text-red-600">
                <Trash2 className="h-4 w-4" />
                Dar de baja
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <div className="absolute inset-x-5 bottom-[52px] flex flex-col gap-2 text-m-hero">
          <div className="flex flex-wrap gap-1.5">
            <MPill tone="lima">{tag}</MPill>
            {statusLabel && <MPill tone="glass">{statusLabel}</MPill>}
            <MPill tone="glass">{hembra ? 'Hembra' : 'Macho'}</MPill>
          </div>
          <h1 className="m-0 truncate text-[34px] font-semibold leading-[38px] tracking-[-0.02em]">
            {animal.name ?? tag}
          </h1>
          <div className="truncate text-sm text-m-hero/80">
            {[animal.breed, animal.paddock ? `Potrero ${animal.paddock.name}` : 'Sin potrero'].filter(Boolean).join(' · ')}
          </div>
        </div>
      </header>

      <MCard className="relative -mt-[50px] flex">
        {[
          { label: 'Peso', value: peso == null ? '—' : `${formatNumber(peso, 1)} kg` },
          { label: 'Ganancia', value: gmd == null ? '—' : `${formatNumber(gmd * 1000)} g/día` },
          { label: 'Edad', value: formatAge(animal.birthDate) },
        ].map((d, i) => (
          <div key={d.label} className={cn('flex min-w-0 flex-1 flex-col gap-0.5 px-3', i === 0 ? 'pl-0' : 'border-l border-m-linea')}>
            <span className="text-xs text-m-mut">{d.label}</span>
            <span className="truncate text-lg font-semibold tabular-nums">{d.value}</span>
          </div>
        ))}
      </MCard>

      <section className="flex gap-2" aria-label={`Registrar para ${animal.name ?? tag}`}>
        {acciones.map((a) => (
          <button
            key={a.label}
            type="button"
            onClick={a.run}
            className="flex flex-1 flex-col items-center gap-1.5 text-sm font-medium text-m-ink"
          >
            <span
              className={cn(
                'flex h-[52px] w-[52px] items-center justify-center rounded-full shadow-m-chip',
                a.lima ? 'bg-m-lima text-m-lima-ink' : 'bg-m-card text-m-hoja-ink',
              )}
            >
              <a.icon className="h-5 w-5" />
            </span>
            {a.label}
          </button>
        ))}
      </section>
    </div>
  );
}

/** Pestaña «Resumen»: nacimiento, retiro y lo último que le pasó. */
export function FichaResumen({ animal }: { animal: AnimalDetail }) {
  const leche = milkWithhold(animal);
  const carne = meatWithhold(animal);
  const ultimos = (animal.events ?? []).slice(0, 4);
  const retiro =
    leche || carne
      ? [leche && `leche hasta ${leche.until.toLocaleDateString('es-CO', { day: 'numeric', month: 'short' })}`, carne && `carne hasta ${carne.until.toLocaleDateString('es-CO', { day: 'numeric', month: 'short' })}`]
          .filter(Boolean)
          .join(' · ')
      : null;

  return (
    <MCard className="flex flex-col gap-3 md:hidden">
      <div className="flex justify-between gap-3">
        <span className="text-m-mut">Nació</span>
        <span className="font-semibold">
          {animal.birthDate
            ? parseLocalDate(animal.birthDate).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' })
            : '—'}
        </span>
      </div>
      <div className="flex justify-between gap-3">
        <span className="text-m-mut">Retiro</span>
        {retiro ? (
          <span className="text-right font-semibold text-[#b42318]">En retiro: {retiro}</span>
        ) : (
          <span className="font-semibold text-m-hoja-ink">Libre</span>
        )}
      </div>
      {ultimos.length > 0 && <div className="h-px bg-m-bg" />}
      {ultimos.map((e, i) => {
        const peso = e.data?.weightKg as number | undefined;
        return (
          <div key={e.id} className="flex items-center gap-3">
            <span
              className={cn(
                'h-2.5 w-2.5 shrink-0 rounded-full',
                i === 0 ? 'bg-m-lima' : 'border-2 border-m-lima',
              )}
            />
            <span className="min-w-0 flex-1 truncate font-medium">
              {EVENT_TYPE_LABELS[e.eventType] ?? e.eventType}
              {peso ? ` · ${formatNumber(peso, 1)} kg` : ''}
            </span>
            <span className="shrink-0 text-sm text-m-mut">{fechaCorta(e.eventDate)}</span>
          </div>
        );
      })}
    </MCard>
  );
}
