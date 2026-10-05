import { useRef, useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import {
  Beef,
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
import { useQueryClient } from '@tanstack/react-query';
import { animalDesdeHato, useAddAnimalPhoto, useAnimal } from '@/hooks/useAnimals';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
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
import { PageContainer, PageHeader } from '@/components/ui/page';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { parseLocalDate } from '@/lib/dates';
import { fotoADataUrl } from '@/lib/image';
import { toast } from '@/components/ui/toast';
import { Loading, LoadingScreen } from '@/components/ui/loading';
import { FilterChips } from '@/components/mobile/surfaces';
import { cn } from '@/lib/utils';
import { FichaHero, FichaReproduccion, FichaResumen, FichaSalud } from '@/pages/animals/FichaMovil';
import { useArchivoProtegido } from '@/lib/archivos';

/** Pestañas de la ficha en el celular; en escritorio se ve todo seguido. */
type FichaTab = 'resumen' | 'salud' | 'reproduccion' | 'datos' | 'historia' | 'traslados' | 'genealogia';

function InfoRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-sm text-foreground">{value ?? '—'}</dd>
    </div>
  );
}

/** Un dato del encabezado: rótulo pequeño arriba, número grande abajo. */
function HeadStat({
  label,
  value,
  hint,
  tone = 'normal',
}: {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  tone?: 'normal' | 'alert';
}) {
  return (
    <div
      className={
        tone === 'alert'
          ? 'rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2'
          : 'rounded-lg border border-border bg-muted/40 px-3 py-2'
      }
    >
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <p
        className={
          tone === 'alert'
            ? 'mt-0.5 text-base font-semibold text-rose-700 dark:text-rose-400'
            : 'mt-0.5 text-base font-semibold text-foreground'
        }
      >
        {value}
      </p>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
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
  const [tab, setTab] = useState<FichaTab>('resumen');
  /** Oculta en el celular lo que no es de la pestaña elegida. */
  const soloEn = (t: FichaTab) => (tab === t ? '' : 'max-md:hidden');

  const { data: detalle, isLoading, error, fetchStatus } = useAnimal(farmId!, animalId!);
  const online = useOnlineStatus();
  const { data: pedigree } = usePedigree(animalId);
  const qc = useQueryClient();
  // Sin señal (o si el servidor no contesta) y sin la ficha guardada, se arma
  // con el hato descargado: mejor lo esencial que «Animal no encontrado». Un
  // 404 de verdad (dado de baja) sí se respeta: ahí hubo respuesta.
  const sinRespuesta = !!error && !(error as { response?: unknown }).response;
  const desdeHato =
    !detalle && (sinRespuesta || !online || fetchStatus === 'paused')
      ? animalDesdeHato(qc, farmId!, animalId!)
      : undefined;
  const animal = detalle ?? desdeHato;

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
  const displayName = animal.name ? `${animal.name} — ${tag}` : tag;

  const peso = animalWeightKg(animal);
  const gmd = animalGmd(animal);
  const retiroLeche = milkWithhold(animal);
  const retiroCarne = meatWithhold(animal);
  const foto = animal.photos?.find((p) => p.isPrimary) ?? animal.photos?.[0];

  const tabs: { value: FichaTab; label: string }[] = [
    { value: 'resumen', label: 'Resumen' },
    { value: 'salud', label: 'Salud' },
    ...(animal.sex === 'FEMALE' ? [{ value: 'reproduccion' as const, label: 'Reproducción' }] : []),
    { value: 'datos', label: 'Datos' },
    { value: 'historia', label: 'Historia' },
    ...(animal.movements?.length ? [{ value: 'traslados' as const, label: 'Traslados' }] : []),
    { value: 'genealogia', label: 'Genealogía' },
  ];

  return (
    <>
      {/* Celular: foto, datos y acciones; fuera del PageContainer para no
          mover el escritorio. */}
      <FichaHero
        animal={animal}
        farmId={farmId!}
        statusLabel={statusLabel}
        onAction={setQuickAction}
        onTransfer={() => setShowTransfer(true)}
        onExit={() => setShowExit(true)}
      />
      <div className="mb-4 flex flex-col gap-3.5 md:hidden">
        <FilterChips tabs label="Secciones de la ficha" options={tabs} value={tab} onChange={setTab} />
        {tab === 'resumen' && <FichaResumen animal={animal} />}
        {tab === 'salud' && <FichaSalud animal={animal} soloHato={!!desdeHato} />}
        {tab === 'reproduccion' && (
          <FichaReproduccion animal={animal} statusLabel={statusLabel} soloHato={!!desdeHato} />
        )}
      </div>

    <PageContainer className="max-md:space-y-0">
      {/* Breadcrumb */}
      <div className="flex items-center gap-2 text-sm text-muted-foreground max-md:hidden">
        <Link to={`/farms/${farmId}/animals`} className="hover:text-primary">
          Animales
        </Link>
        <span>/</span>
        <span className="text-foreground">{tag}</span>
      </div>

      {/* Header */}
      <PageHeader
        className="max-md:hidden"
        icon={Beef}
        title={displayName}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <span>{animal.sex === 'FEMALE' ? 'Hembra' : 'Macho'}</span>
            {animal.breed && (
              <>
                <span className="text-muted-foreground/50">·</span>
                <span>{animal.breed}</span>
              </>
            )}
            {statusLabel && (
              <span className={`rounded-full px-2 py-0.5 text-sm font-medium ${statusColor}`}>
                {statusLabel}
              </span>
            )}
          </span>
        }
        actions={
          <>
            <Button asChild variant="outline">
              <Link to={`/farms/${farmId}/animals/${animalId}/timeline`}>
                <History className="h-4 w-4" />
                Historia clínica
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link to={`/farms/${farmId}/animals/${animalId}/edit`}>
                <Pencil className="h-4 w-4" />
                Editar
              </Link>
            </Button>
            <Button variant="destructive" onClick={() => setShowExit(true)}>
              <Trash2 className="h-4 w-4" />
              Dar de baja
            </Button>
          </>
        }
      />

      {/* Lo que hay que saber sin bajar la pantalla */}
      <Card className="p-5 max-md:hidden">
        <div className="flex flex-col gap-4 sm:flex-row">
          <Foto farmId={farmId!} animalId={animalId!} url={foto?.url} tag={tag} />
          <div className="grid flex-1 grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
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
                tone="alert"
                value={
                  <span className="flex items-center gap-1">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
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
              <HeadStat label="Retiro activo" value="Ninguno" />
            )}
          </div>
        </div>

        {/* Acciones rápidas: lo que se apunta parado al lado del animal */}
        <div className="mt-4 flex flex-wrap gap-2 border-t border-border pt-4">
          {ACCIONES.filter((a) => !a.femaleOnly || animal.sex === 'FEMALE').map((a) => (
            <Button key={a.id} variant="outline" onClick={() => setQuickAction(a.id)}>
              <a.icon className="h-5 w-5" />
              {a.label}
            </Button>
          ))}
          <Button variant="outline" onClick={() => setShowTransfer(true)}>
            <MapPin className="h-5 w-5" />
            Trasladar
          </Button>
        </div>
      </Card>

      {/* Info grid */}
      <Card className={cn('p-5', soloEn('datos'))}>
        {/* La foto vive en la tarjeta de arriba, que en el celular no se ve. */}
        <div className="mb-4 md:hidden">
          <Foto farmId={farmId!} animalId={animalId!} url={foto?.url} tag={tag} />
        </div>
        <h2 className="text-base font-semibold mb-4 text-foreground">Datos del animal</h2>
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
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
      <Card className={cn('p-5', soloEn('historia'))}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-semibold text-foreground">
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
        <Card className={cn('p-5', soloEn('traslados'))}>
          <details>
            <summary className="cursor-pointer select-none font-semibold text-foreground">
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
      <Card className={cn('p-5', soloEn('genealogia'))}>
        <details>
          <summary className="cursor-pointer select-none font-semibold text-foreground">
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
    </>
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

  // En la app nativa la foto se baja con la sesión (ver lib/archivos).
  const visible = useArchivoProtegido(url);
  const hayFoto = !!visible && !rota;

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
        className="block h-32 w-32 overflow-hidden rounded-xl border border-border transition-colors hover:border-primary disabled:opacity-60"
      >
        {hayFoto ? (
          <img
            src={visible}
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
