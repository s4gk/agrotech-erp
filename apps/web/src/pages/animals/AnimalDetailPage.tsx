import { useRef, useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import {
  ChevronLeft,
  Pencil,
  Trash2,
  History,
  Scale,
  Syringe,
  Stethoscope,
  Heart,
  MapPin,
  Camera,
  AlertTriangle,
} from 'lucide-react';
import { useAddAnimalPhoto, useAnimal } from '@/hooks/useAnimals';
import { usePedigree } from '@/hooks/useGenealogy';
import { PedigreeTree } from '@/components/genealogy/PedigreeTree';
import { QuickRecordSheet, type QuickActionId } from '@/components/quick/QuickRecordSheet';
import { TransferDialog } from '@/components/animals/TransferDialog';
import { ExitDialog } from '@/components/animals/ExitDialog';
import {
  FEMALE_STATUS_LABELS,
  MALE_STATUS_LABELS,
  STATUS_COLORS,
  EVENT_TYPE_LABELS,
} from '@/types/animal.types';
import {
  animalGmd,
  animalTag,
  animalWeightKg,
  formatAge,
  meatWithhold,
  milkWithhold,
} from '@/lib/animals';
import { PageContainer } from '@/components/ui/page';
import { ChapetaTag } from '@/components/animals/ChapetaTag';
import { cn } from '@/lib/utils';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { parseLocalDate } from '@/lib/dates';
import { fotoADataUrl } from '@/lib/image';
import { toast } from '@/components/ui/toast';
import { Loading, LoadingScreen } from '@/components/ui/loading';

function InfoRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-border/60 py-2.5 last:border-0 sm:block sm:border-0 sm:py-0">
      <dt className="text-sm text-muted-foreground sm:text-xs sm:font-bold sm:uppercase sm:tracking-[0.12em]">{label}</dt>
      <dd className="text-right text-base font-medium text-foreground sm:mt-1 sm:text-left">{value ?? '—'}</dd>
    </div>
  );
}

/** Un dato de la tarjeta de identidad: rótulo pequeño arriba, cifra grande abajo. */
function HeadStat({
  label,
  value,
  hint,
  tone = 'normal',
  className,
}: {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  tone?: 'normal' | 'alert';
  className?: string;
}) {
  return (
    <div className={cn('bg-card px-5 py-4', tone === 'alert' && 'bg-danger/8', className)}>
      <p className="text-xs font-bold uppercase tracking-[0.12em] text-muted-foreground">{label}</p>
      <p
        className={cn(
          'mt-1.5 font-display text-2xl font-semibold leading-tight',
          tone === 'alert' ? 'text-danger-foreground' : 'text-foreground',
        )}
      >
        {value}
      </p>
      {hint && <p className="mt-0.5 text-sm text-muted-foreground">{hint}</p>}
    </div>
  );
}

const ACCIONES: { id: QuickActionId; label: string; icon: React.ComponentType<{ className?: string }>; femaleOnly?: boolean }[] = [
  { id: 'weight', label: 'Pesar', icon: Scale },
  { id: 'vaccine', label: 'Vacunar', icon: Syringe },
  { id: 'treatment', label: 'Tratar', icon: Stethoscope },
  { id: 'heat', label: 'Celo', icon: Heart, femaleOnly: true },
];

export function AnimalDetailPage() {
  const { farmId, animalId } = useParams<{ farmId: string; animalId: string }>();
  const navigate = useNavigate();
  const [quickAction, setQuickAction] = useState<QuickActionId | null>(null);
  const [showTransfer, setShowTransfer] = useState(false);
  const [showExit, setShowExit] = useState(false);

  const { data: animal, isLoading } = useAnimal(farmId!, animalId!);
  const { data: pedigree } = usePedigree(animalId);

  if (isLoading) {
    return (
      <LoadingScreen label="Cargando el animal…" />
    );
  }

  if (!animal) {
    return (
      <div className="py-20 text-center text-muted-foreground">
        Animal no encontrado.{' '}
        <Link to={`/farms/${farmId}/animals`} className="text-primary hover:underline">
          Volver al listado
        </Link>
      </div>
    );
  }

  const statusKey = animal.sex === 'FEMALE' ? animal.femaleStatus : animal.maleStatus;
  const statusLabel = statusKey
    ? (FEMALE_STATUS_LABELS[statusKey] ?? MALE_STATUS_LABELS[statusKey] ?? statusKey)
    : null;
  const statusColor = statusKey ? (STATUS_COLORS[statusKey] ?? 'bg-muted text-muted-foreground') : '';
  const tag = animalTag(animal);

  const peso = animalWeightKg(animal);
  const gmd = animalGmd(animal);
  const retiroLeche = milkWithhold(animal);
  const retiroCarne = meatWithhold(animal);
  const foto = animal.photos?.find((p) => p.isPrimary) ?? animal.photos?.[0];

  return (
    <PageContainer>
      <Link
        to={`/farms/${farmId}/animals`}
        className="inline-flex items-center gap-1 text-sm font-semibold text-muted-foreground hover:text-primary"
      >
        <ChevronLeft className="h-4 w-4" />
        Animales
      </Link>

      {/* Tarjeta de identidad: quién es, cómo está y qué se le puede apuntar. */}
      <Card className="overflow-hidden">
        <div className="p-5 sm:p-6">
          <div className="flex items-start gap-4 sm:gap-5">
            <Foto farmId={farmId!} animalId={animalId!} url={foto?.url} tag={tag} />
            <div className="min-w-0 flex-1">
              <ChapetaTag animal={animal} size="lg" />
              <h1 className="mt-2.5 text-3xl font-semibold leading-tight text-foreground sm:mt-3 sm:text-4xl">
                {animal.name ?? tag}
              </h1>
              <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-base text-muted-foreground">
                <span>{animal.sex === 'FEMALE' ? '♀ Hembra' : '♂ Macho'}</span>
                {animal.breed && (
                  <>
                    <span className="text-muted-foreground/50">·</span>
                    <span>{animal.breed}</span>
                  </>
                )}
                {statusLabel && (
                  <span className={cn('rounded-full px-2.5 py-0.5 text-sm font-medium', statusColor)}>
                    {statusLabel}
                  </span>
                )}
              </p>
            </div>
            <div className="hidden shrink-0 lg:block">
              <div className="flex flex-wrap gap-2">
                <Button asChild variant="outline" size="sm">
                  <Link to={`/farms/${farmId}/animals/${animalId}/timeline`}>
                    <History className="h-4 w-4" />
                    Historia clínica
                  </Link>
                </Button>
                <Button asChild variant="outline" size="sm">
                  <Link to={`/farms/${farmId}/animals/${animalId}/edit`}>
                    <Pencil className="h-4 w-4" />
                    Editar
                  </Link>
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-danger-foreground hover:bg-danger/10 hover:text-danger-foreground"
                  onClick={() => setShowExit(true)}
                >
                  <Trash2 className="h-4 w-4" />
                  Dar de baja
                </Button>
              </div>
            </div>
          </div>
          <div className="mt-4 lg:hidden">
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="outline" size="sm">
                <Link to={`/farms/${farmId}/animals/${animalId}/timeline`}>
                  <History className="h-4 w-4" />
                  Historia clínica
                </Link>
              </Button>
              <Button asChild variant="outline" size="sm">
                <Link to={`/farms/${farmId}/animals/${animalId}/edit`}>
                  <Pencil className="h-4 w-4" />
                  Editar
                </Link>
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="text-danger-foreground hover:bg-danger/10 hover:text-danger-foreground"
                onClick={() => setShowExit(true)}
              >
                <Trash2 className="h-4 w-4" />
                Dar de baja
              </Button>
            </div>
          </div>
          <div>
            {/* Acciones rápidas: lo que se apunta parado al lado del animal */}
            <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-5">
              {ACCIONES.filter((a) => !a.femaleOnly || animal.sex === 'FEMALE').map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => setQuickAction(a.id)}
                  className="flex h-12 items-center justify-center gap-2 rounded-xl bg-primary/8 text-base font-semibold text-primary ring-1 ring-inset ring-primary/15 transition-colors hover:bg-primary/15"
                >
                  <a.icon className="h-5 w-5" />
                  {a.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setShowTransfer(true)}
                className="flex h-12 items-center justify-center gap-2 rounded-xl bg-primary/8 text-base font-semibold text-primary ring-1 ring-inset ring-primary/15 transition-colors hover:bg-primary/15"
              >
                <MapPin className="h-5 w-5" />
                Trasladar
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-px border-t border-border bg-border sm:grid-cols-3 lg:grid-cols-5">
          <HeadStat label="Edad" value={formatAge(animal.birthDate)} />
          <HeadStat
            label="Peso"
            value={peso == null ? '—' : `${Math.round(peso)} kg`}
            hint={gmd == null ? undefined : `GMD ${gmd.toFixed(3)} kg/día`}
          />
          <HeadStat label="Estado" value={statusLabel ?? '—'} />
          <HeadStat label="Potrero" value={animal.paddock?.name ?? 'Sin potrero'} />
          {retiroLeche || retiroCarne ? (
            <HeadStat
              label="Retiro activo"
              className="col-span-2 sm:col-span-1"
              tone="alert"
              value={
                <span className="flex items-center gap-1.5">
                  <AlertTriangle className="h-5 w-5 shrink-0" />
                  {retiroLeche ? 'Leche' : ''}
                  {retiroLeche && retiroCarne ? ' y ' : ''}
                  {retiroCarne ? 'Carne' : ''}
                </span>
              }
              hint={
                <>
                  {retiroLeche && `Leche hasta ${retiroLeche.until.toLocaleDateString('es-CO')}. `}
                  {retiroCarne && `Carne hasta ${retiroCarne.until.toLocaleDateString('es-CO')}.`}
                </>
              }
            />
          ) : (
            <HeadStat label="Retiro activo" value="Ninguno" className="col-span-2 sm:col-span-1" />
          )}
        </div>
      </Card>

      {/* Info grid */}
      <Card className="p-5">
        <h2 className="mb-4 text-xl font-semibold text-foreground">Datos del animal</h2>
        <dl className="grid grid-cols-1 sm:grid-cols-3 sm:gap-x-6 sm:gap-y-5">
          <InfoRow label="Chapeta oficial" value={animal.officialTag} />
          <InfoRow label="Chapeta particular" value={animal.privateTag} />
          <InfoRow label="Nombre" value={animal.name} />
          <InfoRow label="Raza" value={animal.breed} />
          <InfoRow
            label="Fecha nacimiento"
            value={animal.birthDate ? parseLocalDate(animal.birthDate).toLocaleDateString('es-CO') : null}
          />
          <InfoRow label="Color" value={animal.color} />
          <InfoRow label="Hierro" value={animal.brandMark} />
          <InfoRow label="Marcas" value={animal.marks} />
          <InfoRow
            label="Padre"
            value={
              animal.sire ? (
                <Link
                  to={`/farms/${farmId}/animals/${animal.sire.id}`}
                  className="text-primary hover:underline"
                >
                  {animal.sire.name ?? animal.sire.officialTag ?? animal.sire.id.slice(0, 8)}
                </Link>
              ) : null
            }
          />
          <InfoRow
            label="Madre"
            value={
              animal.dam ? (
                <Link
                  to={`/farms/${farmId}/animals/${animal.dam.id}`}
                  className="text-primary hover:underline"
                >
                  {animal.dam.name ?? animal.dam.officialTag ?? animal.dam.id.slice(0, 8)}
                </Link>
              ) : null
            }
          />
          <InfoRow
            label="Registrado"
            value={new Date(animal.createdAt).toLocaleDateString('es-CO')}
          />
        </dl>
      </Card>

      {/* Events timeline */}
      <Card className="p-5">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-xl font-semibold text-foreground">
            Historial de eventos
            <span className="ml-2 text-sm font-normal text-muted-foreground">
              ({animal.events?.length ?? 0} registros)
            </span>
          </h2>
        </div>

        {!animal.events?.length ? (
          <p className="py-4 text-center text-sm text-muted-foreground">
            No hay eventos registrados para este animal.
          </p>
        ) : (
          <ol className="relative ml-2 space-y-4 border-l border-border">
            {animal.events.map((event) => {
              const label = EVENT_TYPE_LABELS[event.eventType] ?? event.eventType;
              const weight = event.data?.weightKg as number | undefined;
              return (
                <li key={event.id} className="ml-4">
                  <div className="absolute -left-[5px] mt-1.5 h-2.5 w-2.5 rounded-full border-2 border-card bg-primary" />
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="text-sm font-medium text-foreground">{label}</p>
                      {weight && (
                        <p className="text-sm text-muted-foreground">{weight} kg</p>
                      )}
                      {event.notes && (
                        <p className="mt-0.5 text-sm italic text-muted-foreground">{event.notes}</p>
                      )}
                    </div>
                    <time className="ml-4 whitespace-nowrap text-sm text-muted-foreground">
                      {parseLocalDate(event.eventDate).toLocaleDateString('es-CO')}
                    </time>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </Card>

      {/* Traslados: dónde ha estado */}
      {animal.movements?.length ? (
        <Card className="p-5">
          <details>
            <summary className="cursor-pointer select-none font-display text-xl font-semibold text-foreground">
              Traslados de potrero
              <span className="ml-2 text-sm font-normal text-muted-foreground">
                ({animal.movements.length})
              </span>
            </summary>
            <ul className="mt-3 divide-y divide-border">
              {animal.movements.map((m) => (
                <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                  <span className="text-foreground">
                    {m.fromPaddock?.name ?? 'Sin potrero'} → {m.toPaddock?.name ?? 'Sin potrero'}
                    {m.reason && <span className="text-muted-foreground"> · {m.reason}</span>}
                  </span>
                  <time className="text-muted-foreground">
                    {new Date(m.movedAt).toLocaleDateString('es-CO')}
                  </time>
                </li>
              ))}
            </ul>
          </details>
        </Card>
      ) : null}

      {/* Genealogía: plegada y al final. Se consulta una vez al año, no a diario. */}
      <Card className="p-5">
        <details>
          <summary className="cursor-pointer select-none font-display text-xl font-semibold text-foreground">
            Árbol genealógico (4 generaciones)
          </summary>
          <div className="mt-4">
            {pedigree ? (
              <PedigreeTree
                tree={pedigree.tree}
                inbreeding={pedigree.inbreeding}
                generations={4}
                farmId={farmId}
              />
            ) : (
              <Loading label="Cargando la genealogía…" className="py-4" />
            )}
          </div>
        </details>
      </Card>

      <QuickRecordSheet
        open={!!quickAction}
        onOpenChange={(v) => !v && setQuickAction(null)}
        animalId={animalId}
        action={quickAction ?? undefined}
      />

      {showTransfer && (
        <TransferDialog
          farmId={farmId!}
          animalIds={[animalId!]}
          titulo={`Trasladar a ${tag}`}
          defaultToPaddockId={animal.paddock?.id}
          onCancel={() => setShowTransfer(false)}
        />
      )}

      {showExit && (
        <ExitDialog
          farmId={farmId!}
          animalId={animalId!}
          nombre={tag}
          onCancel={() => setShowExit(false)}
          onDone={() => navigate(`/farms/${farmId}/animals`)}
        />
      )}
    </PageContainer>
  );
}

/**
 * Foto del animal.
 *
 * El modelo `AnimalPhoto` existía desde el primer día y no la pintaba nadie:
 * quien reconoce a la vaca por la cara tenía la foto en la galería del celular
 * y ahí se quedaba. Se toma con la cámara trasera, se reduce en el navegador y
 * el servidor la guarda en disco (no en la base) detrás de un endpoint que
 * comprueba que el animal es de tu finca.
 */
function Foto({
  farmId,
  animalId,
  url,
  tag,
}: {
  farmId: string;
  animalId: string;
  url?: string;
  tag: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const subir = useAddAnimalPhoto(farmId, animalId);
  const [rota, setRota] = useState(false);

  async function elegida(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ''; // permite volver a elegir la misma foto
    if (!file) return;
    try {
      const dataUrl = await fotoADataUrl(file);
      await subir.mutateAsync({ dataUrl });
      setRota(false);
      toast.ok(`Foto de ${tag} guardada.`);
    } catch (err) {
      const msg = (err as { response?: { data?: { message?: unknown } } })?.response?.data?.message;
      toast.error(typeof msg === 'string' ? msg : 'No se pudo guardar la foto.');
    }
  }

  const hayFoto = !!url && !rota;

  return (
    <div className="shrink-0">
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        onChange={elegida}
      />
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={subir.isPending}
        aria-label={hayFoto ? `Cambiar la foto de ${tag}` : `Tomar la foto de ${tag}`}
        className="block h-24 w-24 overflow-hidden rounded-2xl sm:h-36 sm:w-36 border border-border transition-colors hover:border-primary disabled:opacity-60"
      >
        {hayFoto ? (
          <img
            src={url}
            alt={`Foto de ${tag}`}
            loading="lazy"
            onError={() => setRota(true)}
            className="h-full w-full object-cover"
          />
        ) : (
          <span className="flex h-full w-full flex-col items-center justify-center gap-1 border-dashed bg-muted/30 text-muted-foreground">
            <Camera className="h-7 w-7" />
            <span className="text-xs">{subir.isPending ? 'Subiendo…' : 'Poner foto'}</span>
          </span>
        )}
      </button>
      {hayFoto && (
        <p className="mt-1 text-center text-xs text-muted-foreground">
          {subir.isPending ? 'Subiendo…' : 'Toca para cambiarla'}
        </p>
      )}
    </div>
  );
}
