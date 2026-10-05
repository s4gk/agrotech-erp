import { Link } from 'react-router-dom';
import { ArrowLeft, CloudOff, History, MapPin, Milk, MoreVertical, Pencil, Scale, Stethoscope, Syringe, Heart, Trash2 } from 'lucide-react';
import type { AnimalDetail } from '@/types/animal.types';
import { EVENT_TYPE_LABELS } from '@/types/animal.types';
import type { QuickActionId } from '@/components/quick/QuickRecordSheet';
import { animalGmd, animalTag, animalWeightKg, formatAge, isLactating, meatWithhold, milkWithhold } from '@/lib/animals';
import { parseLocalDate } from '@/lib/dates';
import { fechaEvento, resumenReproductivo, tratamientos, unirEventos, vacunas } from '@/lib/ficha-campo';
import { useHealthHistory } from '@/hooks/useHealth';
import { useReproductiveHistory } from '@/hooks/useReproduction';
import { cn, formatNumber } from '@/lib/utils';
import { useRegisterHero } from '@/components/mobile/mobile-chrome';
import { HeroLink, heroButtonClass } from '@/components/mobile/hero';
import { FOTOS, MCard, MPill, diaMes } from '@/components/mobile/surfaces';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useArchivoProtegido } from '@/lib/archivos';

/**
 * Ficha del animal en el celular (maqueta Ficha.dc.html): foto arriba a todo
 * lo ancho con el nombre encima, tarjeta de tres datos montada sobre la curva
 * y los cuatro registros del día en botones redondos.
 *
 * Sin foto propia del animal se usa la de vacas en el potrero: el encabezado
 * es de foto por diseño y un hueco gris lo rompería. La foto propia se sigue
 * poniendo y cambiando desde «Datos».
 */

const fechaCorta = (iso: string) => diaMes(parseLocalDate(iso));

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
  const fotoUrl = useArchivoProtegido(foto?.url);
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
          src={fotoUrl ?? FOTOS.vacas}
          alt={fotoUrl ? `Foto de ${tag}` : ''}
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
      ? [leche && `leche hasta el ${diaMes(leche.until)}`, carne && `carne hasta el ${diaMes(carne.until)}`]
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

// ─── Pestañas Salud y Reproducción ───────────────────────────────────────────
//
// Se leen del historial sanitario y reproductivo (guardados en el teléfono
// cuando la ficha se abrió con señal) y, si no están, de los últimos eventos
// que trae la ficha. Sin nada de eso —ficha armada solo con el hato
// descargado— se muestra lo que el hato sabe (retiros, estado) y se dice.

function AvisoParcial({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-start gap-2 rounded-[16px] bg-[#fdf1d6] px-3.5 py-2.5 text-sm text-[#5c3d00]">
      <CloudOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <span>{children}</span>
    </p>
  );
}

function FilaDato({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="text-m-mut">{label}</span>
      <span className="text-right font-semibold">{children}</span>
    </div>
  );
}

/** ¿Quedó algo sin poderse leer? Con señal no se avisa: lo normal es que cargue. */
function sinHistorial(q: { data?: unknown; isError: boolean; fetchStatus: string }) {
  return !q.data && (q.isError || q.fetchStatus === 'paused');
}

export function FichaSalud({ animal, soloHato }: { animal: AnimalDetail; soloHato: boolean }) {
  const historia = useHealthHistory(animal.id);
  const eventos = unirEventos(historia.data, animal.events);
  const activos = tratamientos(eventos).filter((t) => t.activo);
  const anteriores = tratamientos(eventos).filter((t) => !t.activo).slice(0, 5);
  const vac = vacunas(eventos).slice(0, 8);
  const leche = milkWithhold(animal);
  const carne = meatWithhold(animal);
  const parcial = soloHato || sinHistorial(historia);

  return (
    <div className="flex flex-col gap-3.5 md:hidden">
      {parcial && (
        <AvisoParcial>
          {soloHato
            ? 'Sin señal y esta ficha no se había abierto: se ven los retiros del hato descargado, sin vacunas ni tratamientos.'
            : 'Sin señal: se ven los últimos eventos guardados de la ficha, puede faltar historia.'}
        </AvisoParcial>
      )}
      <MCard className="flex flex-col gap-3" aria-label="Retiros">
        <FilaDato label="Retiro de leche">
          {leche ? <span className="text-[#b42318]">Hasta el {diaMes(leche.until)}</span> : <span className="text-m-hoja-ink">Libre</span>}
        </FilaDato>
        <FilaDato label="Retiro de carne">
          {carne ? <span className="text-[#b42318]">Hasta el {diaMes(carne.until)}</span> : <span className="text-m-hoja-ink">Libre</span>}
        </FilaDato>
      </MCard>

      <h2 className="mx-1 mt-1 text-lg font-semibold leading-6">Tratamientos activos</h2>
      {activos.length === 0 ? (
        <p className="rounded-[20px] bg-m-card p-4 text-center text-m-mut">Ninguno en curso.</p>
      ) : (
        activos.map((t) => (
          <MCard key={t.id} className="flex flex-col gap-1.5">
            <div className="flex items-start justify-between gap-2">
              <span className="min-w-0 font-semibold">{t.medicamento}</span>
              <MPill tone="warn">Hasta el {diaMes(t.fin)}</MPill>
            </div>
            {t.diagnostico && <span className="text-sm text-m-mut">{t.diagnostico}</span>}
            {(t.retiroLecheHasta || t.retiroCarneHasta) && (
              <span className="text-sm text-[#b42318]">
                Retiro:{' '}
                {[
                  t.retiroLecheHasta && `leche hasta el ${diaMes(t.retiroLecheHasta)}`,
                  t.retiroCarneHasta && `carne hasta el ${diaMes(t.retiroCarneHasta)}`,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            )}
          </MCard>
        ))
      )}

      <h2 className="mx-1 mt-1 text-lg font-semibold leading-6">Vacunas</h2>
      {vac.length === 0 ? (
        <p className="rounded-[20px] bg-m-card p-4 text-center text-m-mut">
          {parcial ? 'No hay vacunas guardadas en el teléfono.' : 'Sin vacunas registradas.'}
        </p>
      ) : (
        <MCard className="flex flex-col gap-2.5 py-3">
          {vac.map((v) => (
            <div key={v.id} className="flex items-center gap-3">
              <Syringe className="h-4 w-4 shrink-0 text-m-hoja-ink" aria-hidden />
              <span className="min-w-0 flex-1 truncate font-medium">
                {v.vacuna}
                {v.dosisMl ? ` · ${formatNumber(v.dosisMl, 1)} ml` : ''}
              </span>
              <span className="shrink-0 text-sm text-m-mut">{diaMes(v.fecha)}</span>
            </div>
          ))}
        </MCard>
      )}

      {anteriores.length > 0 && (
        <>
          <h2 className="mx-1 mt-1 text-lg font-semibold leading-6">Tratamientos anteriores</h2>
          <MCard className="flex flex-col gap-2.5 py-3">
            {anteriores.map((t) => (
              <div key={t.id} className="flex items-center gap-3">
                <Stethoscope className="h-4 w-4 shrink-0 text-m-mut" aria-hidden />
                <span className="min-w-0 flex-1 truncate">{t.medicamento}</span>
                <span className="shrink-0 text-sm text-m-mut">{diaMes(t.inicio)}</span>
              </div>
            ))}
          </MCard>
        </>
      )}
    </div>
  );
}

const ETIQUETA_REPRO: Record<string, string> = {
  HEAT: 'Celo',
  INSEMINATION: 'Inseminación',
  NATURAL_MATING: 'Monta natural',
};

export function FichaReproduccion({
  animal,
  statusLabel,
  soloHato,
}: {
  animal: AnimalDetail;
  statusLabel: string | null;
  soloHato: boolean;
}) {
  const historia = useReproductiveHistory(animal.id);
  const eventos = unirEventos(historia.data, animal.events);
  const { situacion: s, recientes } = resumenReproductivo(eventos, animal.femaleStatus);
  const parcial = soloHato || sinHistorial(historia);

  return (
    <div className="flex flex-col gap-3.5 md:hidden">
      {parcial && (
        <AvisoParcial>
          {soloHato
            ? 'Sin señal y esta ficha no se había abierto: se ve el estado del hato descargado, sin servicios.'
            : 'Sin señal: se ven los últimos eventos guardados de la ficha, puede faltar historia.'}
        </AvisoParcial>
      )}
      <MCard className="flex flex-col gap-3" aria-label="Situación reproductiva">
        <FilaDato label="Estado">{statusLabel ?? '—'}</FilaDato>
        {s.tipo === 'prenada' && (
          <>
            <div className="h-px bg-m-bg" />
            <div className="flex flex-col gap-0.5">
              <span className="text-sm text-m-mut">Parto esperado</span>
              <span className="text-[28px] font-semibold leading-8 tracking-[-0.01em]">{diaMes(s.partoEsperado)}</span>
              <span className={cn('text-sm', s.diasParaParto < 0 ? 'text-[#b42318]' : 'text-m-mut')}>
                {s.diasParaParto > 0
                  ? `En ${s.diasParaParto} día${s.diasParaParto === 1 ? '' : 's'}`
                  : s.diasParaParto === 0
                    ? 'Hoy'
                    : `Hace ${-s.diasParaParto} días: verificar`}
                {` · servida el ${diaMes(s.servicio)}`}
              </span>
            </div>
          </>
        )}
        {s.tipo === 'por-confirmar' && (
          <>
            <div className="h-px bg-m-bg" />
            <div className="flex flex-col gap-1">
              <MPill tone="warn" className="self-start">
                Preñez por confirmar
              </MPill>
              <span className="font-semibold">
                Servida el {diaMes(s.servicio)} · hace {s.diasDesdeServicio} día{s.diasDesdeServicio === 1 ? '' : 's'}
              </span>
              <span className="text-sm text-m-mut">
                {s.yaSePuede ? 'Ya se puede palpar o hacer ecografía.' : `Confirmar desde el ${diaMes(s.confirmarDesde)}.`}
              </span>
            </div>
          </>
        )}
        {s.tipo === 'vacia' && <FilaDato label="Diagnóstico">Vacía ({diaMes(s.diagnostico)})</FilaDato>}
        {s.tipo === 'sin-servicio' && (
          <FilaDato label="Servicio">
            {s.ultimoParto ? `Sin servicio desde el parto (${diaMes(s.ultimoParto)})` : 'Sin servicios registrados'}
          </FilaDato>
        )}
      </MCard>

      <h2 className="mx-1 mt-1 text-lg font-semibold leading-6">Últimos celos y servicios</h2>
      {recientes.length === 0 ? (
        <p className="rounded-[20px] bg-m-card p-4 text-center text-m-mut">
          {parcial ? 'No hay servicios guardados en el teléfono.' : 'Sin celos ni servicios registrados.'}
        </p>
      ) : (
        <MCard className="flex flex-col gap-2.5 py-3">
          {recientes.map((e) => {
            const toro = typeof e.data?.sireReference === 'string' ? e.data.sireReference : null;
            return (
              <div key={e.id} className="flex items-center gap-3">
                <Heart className="h-4 w-4 shrink-0 text-m-hoja-ink" aria-hidden />
                <span className="min-w-0 flex-1 truncate font-medium">
                  {ETIQUETA_REPRO[e.eventType] ?? e.eventType}
                  {toro ? ` · ${toro}` : ''}
                </span>
                <span className="shrink-0 text-sm text-m-mut">{diaMes(fechaEvento(e.eventDate))}</span>
              </div>
            );
          })}
        </MCard>
      )}
    </div>
  );
}
