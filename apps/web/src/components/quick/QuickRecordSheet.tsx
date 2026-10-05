import { useEffect, useMemo, useState } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Baby,
  Beef,
  Heart,
  MapPin,
  Milk,
  Radio,
  Receipt,
  Scale,
  Search,
  Stethoscope,
  Syringe,
  X,
} from 'lucide-react';
import { crearAnimal, useHerd } from '@/hooks/useAnimals';
import { useRegisterWeight } from '@/hooks/useWeights';
import { useRegisterTreatment, useRegisterVaccination } from '@/hooks/useHealth';
import { useRegisterReproductiveEvent } from '@/hooks/useReproduction';
import { abrirTurno, useSessions } from '@/hooks/useMilk';
import { useCounterparties } from '@/hooks/useCounterparties';
import { useRfidResolver } from '@/hooks/useRfid';
import { useHidScanner } from '@/hooks/useHidScanner';
import { useActiveFarm } from '@/components/layout/FarmSwitcher';
import { isQueued, offlineCapablePost } from '@/lib/offline-queue';
import { todayLocalISO } from '@/lib/dates';
import { animalLabel } from '@/lib/animals';
import { normalizarEpc, type TagIndexEntry } from '@/lib/rfid-local';
import { cn, formatCurrency } from '@/lib/utils';
import { toast } from '@/components/ui/toast';
import { Button, iconActionClass } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/input';
import { MoneyInput } from '@/components/ui/money-input';
import { Loading } from '@/components/ui/loading';
import type { Animal } from '@/types/animal.types';

/**
 * Registro rápido: la hoja que se abre con el botón +.
 *
 * De dónde sale. En el recorrido del ganadero las paradas 03 (pesar), 05
 * (vacunar) y 07 (ordeñar) terminaban con la misma queja: para apuntar un dato
 * de diez segundos hay que abrir el menú, entrar a la sección, buscar el
 * animal, llenar el formulario largo y volver. Cuatro pantallas para escribir
 * un número. En el corral, con una mano y el celular sucio, eso se traduce en
 * que el dato no se apunta: se "recuerda" y se pierde.
 *
 * Qué hace. Una sola hoja, encima de la pantalla en la que estés, con las ocho
 * cosas que se apuntan a diario. El animal se busca una vez arriba —por
 * chapeta, por nombre o pasándole el lector RFID— y sirve para la acción que
 * elijas. Se guarda y se cierra: el aviso lo da el toast, no una pantalla nueva.
 *
 * Qué NO hace. No reemplaza a las pantallas: lo que necesita contexto (la
 * curva de peso, la sesión de ordeño completa, la venta con varios animales y
 * plazo de pago) sigue viviendo en su sección. Aquí van los campos mínimos.
 *
 * Sin señal. Las ocho acciones se encolan (la cola de `lib/offline-queue`) y
 * el aviso lo dice sin disimulo. Hasta el ordeño con el turno sin abrir: el id
 * del turno lo pone el teléfono y la cola sube la apertura antes que los
 * litros. El lector RFID se resuelve con lo descargado; una chapeta que no
 * aparece se ofrece dar de alta ahí mismo.
 */

// ─── Catálogo de acciones ────────────────────────────────────────────────────

export type QuickActionId =
  | 'weight'
  | 'vaccine'
  | 'treatment'
  | 'milk'
  | 'heat'
  | 'birth'
  | 'sale'
  | 'newAnimal';

type ActionId = QuickActionId;

interface ActionDef {
  id: ActionId;
  label: string;
  hint: string;
  icon: React.ComponentType<{ className?: string }>;
  /** Sin animal elegido no tiene sentido mostrar el formulario. */
  needsAnimal: boolean;
  /** Solo aplica a hembras: el buscador filtra y no ofrece machos. */
  femaleOnly?: boolean;
}

const ACTIONS: ActionDef[] = [
  { id: 'weight', label: 'Pesaje', hint: 'Peso del día', icon: Scale, needsAnimal: true },
  { id: 'vaccine', label: 'Vacuna', hint: 'Dosis aplicada', icon: Syringe, needsAnimal: true },
  { id: 'treatment', label: 'Tratamiento', hint: 'Droga y retiro', icon: Stethoscope, needsAnimal: true },
  { id: 'milk', label: 'Ordeño', hint: 'Litros del turno', icon: Milk, needsAnimal: true, femaleOnly: true },
  { id: 'heat', label: 'Celo o servicio', hint: 'Celo, monta o pajilla', icon: Heart, needsAnimal: true, femaleOnly: true },
  { id: 'birth', label: 'Parto', hint: 'Cría y lactancia', icon: Baby, needsAnimal: true, femaleOnly: true },
  { id: 'sale', label: 'Venta', hint: 'Leche o animal', icon: Receipt, needsAnimal: false },
  { id: 'newAnimal', label: 'Nuevo animal', hint: 'Alta en el hato', icon: Beef, needsAnimal: false },
];

// ─── Utilidades ──────────────────────────────────────────────────────────────

/** Mensaje del servidor si lo hay; si no, el nuestro. Nunca un "[object Object]". */
function errMsg(e: unknown, fallback: string): string {
  const raw = (e as { response?: { data?: { message?: unknown } } })?.response?.data?.message;
  if (Array.isArray(raw)) return raw.filter((x) => typeof x === 'string').join('. ') || fallback;
  return typeof raw === 'string' && raw.trim() ? raw : fallback;
}

const OFFLINE_MSG = 'Guardado sin señal. Se manda solo al reconectar.';

// ─── La hoja ─────────────────────────────────────────────────────────────────

export interface QuickRecordSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /**
   * Animal ya elegido. Lo usa la ficha del animal: si el ganadero está mirando
   * a la vaca 214 y toca "Pesar", volver a buscarla en un buscador es el clic
   * de más que esta hoja vino a quitar.
   */
  animalId?: string;
  /** Acción con la que abrir directamente, sin pasar por la rejilla. */
  action?: QuickActionId;
}

export function QuickRecordSheet({ open, onOpenChange, animalId, action }: QuickRecordSheetProps) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/50 animate-in fade-in-0" />
        <DialogPrimitive.Content
          className={cn(
            // En el celular es una hoja que sube desde abajo, pegada al pulgar.
            'fixed inset-x-0 bottom-0 z-50 flex max-h-[92vh] flex-col overflow-hidden',
            'rounded-t-2xl border-t border-border bg-card shadow-2xl animate-in slide-in-from-bottom-4',
            // Diseño móvil: hoja menta con radio 28 (docs/diseno-movil/Registro).
            'max-sm:rounded-t-[28px] max-sm:border-0 max-sm:bg-m-bg max-sm:text-m-ink',
            // En escritorio es un diálogo centrado normal.
            'sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-[34rem] sm:max-w-[calc(100vw-2rem)]',
            'sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl sm:border',
          )}
        >
          <span aria-hidden className="mx-auto mt-2.5 h-[5px] w-10 shrink-0 rounded-full bg-[#c5cfbd] sm:hidden" />
          <QuickRecordBody
            onClose={() => onOpenChange(false)}
            initialAnimalId={animalId}
            initialAction={action}
          />
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

function QuickRecordBody({
  onClose,
  initialAnimalId,
  initialAction,
}: {
  onClose: () => void;
  initialAnimalId?: string;
  initialAction?: ActionId;
}) {
  const { farmId } = useActiveFarm();
  const [actionId, setActionId] = useState<ActionId | null>(initialAction ?? null);
  const [animal, setAnimal] = useState<Animal | null>(null);
  /** Chapeta leída que no está en el hato: se ofrece darla de alta. */
  const [epcNuevo, setEpcNuevo] = useState<string | null>(null);
  const { data: herd } = useHerd(farmId ?? '');

  // Con animal preseleccionado no hay que buscar nada: se siembra en cuanto el
  // hato cacheado está en memoria (viene de IndexedDB, así que es inmediato).
  useEffect(() => {
    if (!initialAnimalId || animal?.id === initialAnimalId) return;
    const found = (herd ?? []).find((a) => a.id === initialAnimalId);
    if (found) setAnimal(found);
  }, [initialAnimalId, herd, animal?.id]);

  const action = ACTIONS.find((a) => a.id === actionId) ?? null;

  function pickAction(next: ActionId) {
    const def = ACTIONS.find((a) => a.id === next);
    // Si venías con un toro elegido y entras a Parto, la selección estorba más
    // de lo que ayuda: se suelta y se vuelve a buscar.
    if (def?.femaleOnly && animal?.sex === 'MALE') setAnimal(null);
    setActionId(next);
  }

  return (
    <>
      <div className="flex items-center gap-2 border-b border-border p-4 max-sm:border-0 max-sm:pb-2 max-sm:pt-3">
        {action && (
          <button
            type="button"
            onClick={() => setActionId(null)}
            aria-label="Volver a la lista"
            className={cn(iconActionClass, '-ml-2.5 text-muted-foreground hover:bg-secondary')}
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
        )}
        <div className="min-w-0 flex-1">
          <DialogPrimitive.Title className="truncate text-lg font-semibold text-foreground max-sm:text-[22px] max-sm:leading-7 max-sm:text-m-ink">
            {action ? action.label : 'Registrar'}
          </DialogPrimitive.Title>
          {!action && <p className="text-sm text-m-mut sm:hidden">¿Qué pasó en el potrero?</p>}
        </div>
        <DialogPrimitive.Close
          aria-label="Cerrar"
          className={cn(iconActionClass, '-mr-2.5 text-muted-foreground hover:bg-secondary max-sm:mr-0 max-sm:rounded-full max-sm:bg-m-card max-sm:text-m-ink')}
        >
          <X className="h-5 w-5" />
        </DialogPrimitive.Close>
      </div>
      <DialogPrimitive.Description className="sr-only">
        Apunta lo del día sin salir de la pantalla en la que estás.
      </DialogPrimitive.Description>

      <div className="flex-1 overflow-y-auto p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        {!farmId ? (
          <NoFarm onClose={onClose} />
        ) : (
          <>
            {action?.id !== 'newAnimal' && (
              <AnimalPicker
                farmId={farmId}
                animal={animal}
                onPick={setAnimal}
                femaleOnly={!!action?.femaleOnly}
                optional={!!action && !action.needsAnimal}
                onChapetaDesconocida={(epc) => {
                  setEpcNuevo(epc);
                  setActionId('newAnimal');
                }}
              />
            )}

            {!action ? (
              <>
                <ActionGrid onPick={pickAction} />
                <Link
                  to={`/farms/${farmId}/rfid/scan`}
                  onClick={onClose}
                  className="mt-4 flex h-[60px] items-center gap-3 rounded-full bg-m-noche pl-[18px] pr-2 font-semibold text-m-hero sm:hidden"
                >
                  <Radio className="h-5 w-5" />
                  <span className="flex-1">Leer chapeta con RFID</span>
                  <span className="flex h-11 w-11 items-center justify-center rounded-full bg-m-lima text-m-lima-ink">
                    <ArrowLeft className="h-5 w-5 rotate-180" />
                  </span>
                </Link>
              </>
            ) : action.needsAnimal && !animal ? (
              <p className="rounded-xl border border-dashed border-border p-6 text-center text-base text-muted-foreground">
                Busca el animal arriba para seguir con {action.label.toLowerCase()}.
              </p>
            ) : (
              <ActionForm
                action={action}
                farmId={farmId}
                animal={animal}
                epc={action.id === 'newAnimal' ? epcNuevo : null}
                onDone={onClose}
                onBack={() => {
                  setEpcNuevo(null);
                  setActionId(null);
                }}
              />
            )}
          </>
        )}
      </div>
    </>
  );
}

function NoFarm({ onClose }: { onClose: () => void }) {
  return (
    <div className="py-6 text-center">
      <MapPin className="mx-auto mb-3 h-10 w-10 text-muted-foreground/40" />
      <p className="text-base text-muted-foreground">
        Elige una finca para poder registrar.
      </p>
      <Button asChild variant="outline" className="mt-4">
        <Link to="/farms" onClick={onClose}>
          Ver mis fincas
        </Link>
      </Button>
    </div>
  );
}

function ActionGrid({ onPick }: { onPick: (id: ActionId) => void }) {
  return (
    <div className="grid grid-cols-2 gap-2 max-sm:gap-2.5 sm:grid-cols-4">
      {ACTIONS.map((a) => (
        <button
          key={a.id}
          type="button"
          onClick={() => onPick(a.id)}
          className="flex min-h-[6rem] flex-col items-center justify-center gap-1.5 rounded-xl border border-border bg-background p-3 text-center transition-colors hover:border-primary/50 hover:bg-secondary max-sm:min-h-[112px] max-sm:items-start max-sm:justify-start max-sm:gap-0.5 max-sm:rounded-[20px] max-sm:border-0 max-sm:bg-m-card max-sm:p-3.5 max-sm:text-left max-sm:shadow-m-chip max-sm:hover:bg-m-card"
        >
          <span className="max-sm:mb-2.5 max-sm:flex max-sm:h-11 max-sm:w-11 max-sm:items-center max-sm:justify-center max-sm:rounded-full max-sm:bg-m-hoja">
            <a.icon className="h-7 w-7 text-primary max-sm:h-5 max-sm:w-5 max-sm:text-m-hoja-ink" />
          </span>
          <span className="text-sm font-semibold leading-tight text-foreground max-sm:text-base max-sm:text-m-ink">{a.label}</span>
          <span className="text-xs leading-tight text-muted-foreground max-sm:text-sm max-sm:text-m-mut">{a.hint}</span>
        </button>
      ))}
    </div>
  );
}

// ─── Buscador de animal ──────────────────────────────────────────────────────

function AnimalPicker({
  farmId,
  animal,
  onPick,
  femaleOnly,
  optional,
  onChapetaDesconocida,
}: {
  farmId: string;
  animal: Animal | null;
  onPick: (a: Animal | null) => void;
  femaleOnly: boolean;
  optional: boolean;
  onChapetaDesconocida: (epc: string) => void;
}) {
  const [query, setQuery] = useState('');
  // El hato entero viene cacheado en IndexedDB (mismo hook que usan Pesos y
  // Ordeño), así que el buscador también funciona sin señal.
  const { data: herd, isLoading } = useHerd(farmId);
  const resolver = useRfidResolver(farmId);

  const pool = useMemo(() => {
    const list = (herd ?? []).filter((a) => a.isActive);
    return femaleOnly ? list.filter((a) => a.sex === 'FEMALE') : list;
  }, [herd, femaleOnly]);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return pool
      .filter((a) =>
        `${a.officialTag ?? ''} ${a.privateTag ?? ''} ${a.name ?? ''}`.toLowerCase().includes(q),
      )
      .slice(0, 8);
  }, [pool, query]);

  // Lector RFID de mano (emula teclado). Se resuelve en el teléfono (índice
  // de chapetas + hato descargados); solo si ahí no aparece y hay señal se le
  // pregunta al servidor. Sin encontrarla, se ofrece el alta con esa chapeta.
  useHidScanner(async (epc: string) => {
    try {
      const r = await resolver(epc);
      const found = r.animal && (!femaleOnly || r.animal.sex === 'FEMALE') ? r.animal : null;
      if (found) {
        onPick(found);
        setQuery('');
        return;
      }
      if (r.animal) {
        toast.error(`${animalLabel(r.animal)} es macho: esta acción es solo para hembras.`);
        return;
      }
      toast.error(`La chapeta ${normalizarEpc(epc)} no está en el hato de esta finca.`, {
        duration: 10000,
        action: { label: 'Dar de alta', onClick: () => onChapetaDesconocida(epc) },
      });
    } catch {
      toast.error('No pude leer la chapeta electrónica.');
    }
  });

  if (animal) {
    return (
      <div className="mb-4 flex items-center gap-3 rounded-xl border border-primary/40 bg-primary/5 p-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-lg font-bold text-primary">
          {animal.sex === 'FEMALE' ? '♀' : '♂'}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-base font-semibold text-foreground">{animalLabel(animal)}</p>
          <p className="truncate text-sm text-muted-foreground">
            {[animal.name, animal.breed].filter(Boolean).join(' · ') || 'Sin nombre'}
          </p>
        </div>
        <Button type="button" variant="ghost" size="sm" onClick={() => onPick(null)}>
          Cambiar
        </Button>
      </div>
    );
  }

  return (
    <div className="mb-4">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          // El lector de mano teclea muy rápido: marcamos el campo para que
          // `useHidScanner` no lo confunda con escritura humana.
          data-rfid-capture="true"
          autoComplete="off"
          placeholder={optional ? 'Animal (opcional): chapeta o nombre' : 'Chapeta, nombre o pasa el lector'}
          aria-label="Buscar animal"
          className="pl-10"
        />
        <Radio className="pointer-events-none absolute right-3 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground/60" />
      </div>

      {query.trim() && (
        <div className="mt-2 overflow-hidden rounded-xl border border-border">
          {isLoading && matches.length === 0 ? (
            <Loading label="Cargando el hato…" className="p-3 text-left" />
          ) : matches.length === 0 ? (
            <p className="p-3 text-sm text-muted-foreground">
              Ningún animal {femaleOnly ? '(hembra) ' : ''}con “{query.trim()}”.
            </p>
          ) : (
            matches.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => {
                  onPick(a);
                  setQuery('');
                }}
                className="flex w-full items-center gap-2 border-b border-border/60 px-3 py-3 text-left last:border-0 hover:bg-secondary"
              >
                <span className="text-base font-semibold text-foreground">{animalLabel(a)}</span>
                {a.name && <span className="truncate text-sm text-muted-foreground">· {a.name}</span>}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}

// ─── Andamio común de los formularios ────────────────────────────────────────

function QuickForm({
  onSubmit,
  pending,
  onBack,
  submitLabel = 'Guardar',
  children,
}: {
  onSubmit: React.FormEventHandler<HTMLFormElement>;
  pending: boolean;
  onBack: () => void;
  submitLabel?: string;
  children: React.ReactNode;
}) {
  return (
    <form onSubmit={onSubmit} className="space-y-3">
      {children}
      <div className="flex gap-2 pt-1">
        <Button type="button" variant="outline" className="flex-1" onClick={onBack}>
          Volver
        </Button>
        <Button type="submit" className="flex-[2]" disabled={pending}>
          {pending ? 'Guardando…' : submitLabel}
        </Button>
      </div>
    </form>
  );
}

/** Dos campos cortos por fila (número + fecha): caben de sobra en 360 px. */
function Pair({ children }: { children: React.ReactNode }) {
  return <div className="grid grid-cols-2 gap-3">{children}</div>;
}

interface FormProps {
  farmId: string;
  animal: Animal | null;
  /** Chapeta electrónica leída que no estaba en el hato (solo Nuevo animal). */
  epc?: string | null;
  onDone: () => void;
  onBack: () => void;
}

function ActionForm({ action, ...rest }: FormProps & { action: ActionDef }) {
  switch (action.id) {
    case 'weight':
      return <WeightForm {...rest} />;
    case 'vaccine':
      return <VaccineForm {...rest} />;
    case 'treatment':
      return <TreatmentForm {...rest} />;
    case 'milk':
      return <MilkForm {...rest} />;
    case 'heat':
      return <HeatForm {...rest} />;
    case 'birth':
      return <BirthForm {...rest} />;
    case 'sale':
      return <SaleForm {...rest} />;
    case 'newAnimal':
      return <NewAnimalForm {...rest} />;
  }
}

const ROUTES = ['Subcutánea', 'Intramuscular', 'Oral', 'Intranasal', 'Intravenosa'];

const numberField = (msg: string, max = 1_000_000) =>
  z
    .union([z.string(), z.number()])
    .transform((v) => Number(v))
    .refine((v) => Number.isFinite(v) && v > 0 && v <= max, msg);

const optionalNumber = z
  .union([z.string(), z.number()])
  .transform((v) => (v === '' || v == null ? undefined : Number(v)))
  .optional();

// ─── Pesaje ──────────────────────────────────────────────────────────────────

const weightSchema = z.object({
  weightKg: numberField('Peso inválido', 2000),
  weightDate: z.string().min(8, 'Fecha requerida'),
});
type WeightValues = z.infer<typeof weightSchema>;

function WeightForm({ animal, onDone, onBack }: FormProps) {
  const registerWeight = useRegisterWeight();
  const { register, handleSubmit, formState: { errors } } = useForm<WeightValues>({
    resolver: zodResolver(weightSchema),
    defaultValues: { weightDate: todayLocalISO() },
  });

  async function submit(v: WeightValues) {
    if (!animal) return;
    try {
      const res = await registerWeight.mutateAsync({
        animalId: animal.id,
        weightKg: v.weightKg,
        weightDate: v.weightDate,
      });
      toast.ok(
        isQueued(res)
          ? OFFLINE_MSG
          : res.gmd != null
            ? `${animalLabel(animal)}: ${v.weightKg} kg. GMD ${res.gmd.toFixed(3)} kg/día.`
            : `${animalLabel(animal)}: ${v.weightKg} kg apuntados.`,
      );
      onDone();
    } catch (e) {
      toast.error(errMsg(e, 'No pude guardar el pesaje.'));
    }
  }

  return (
    <QuickForm onSubmit={handleSubmit(submit)} pending={registerWeight.isPending} onBack={onBack}>
      <Pair>
        <Field label="Peso (kg) *" error={errors.weightKg?.message}>
          <Input type="number" step="0.1" inputMode="decimal" autoFocus {...register('weightKg')} />
        </Field>
        <Field label="Fecha *" error={errors.weightDate?.message}>
          <Input type="date" {...register('weightDate')} />
        </Field>
      </Pair>
    </QuickForm>
  );
}

// ─── Vacuna ──────────────────────────────────────────────────────────────────

const vaccineSchema = z.object({
  vaccine: z.string().min(2, 'Requerido').max(120),
  doseMl: numberField('Dosis inválida', 500),
  route: z.string().min(2, 'Requerido'),
  applicationDate: z.string().min(8, 'Fecha requerida'),
  lotNumber: z.string().max(80).optional().or(z.literal('')),
  milkWithholdDays: optionalNumber,
  meatWithholdDays: optionalNumber,
});
type VaccineValues = z.infer<typeof vaccineSchema>;

function VaccineForm({ animal, onDone, onBack }: FormProps) {
  const registerVaccination = useRegisterVaccination();
  const { register, handleSubmit, formState: { errors } } = useForm<VaccineValues>({
    resolver: zodResolver(vaccineSchema),
    defaultValues: { applicationDate: todayLocalISO(), route: ROUTES[0], doseMl: 1 },
  });

  async function submit(v: VaccineValues) {
    if (!animal) return;
    try {
      const res = await registerVaccination.mutateAsync({
        animalIds: [animal.id],
        vaccine: v.vaccine,
        lotNumber: v.lotNumber || undefined,
        doseMl: v.doseMl,
        route: v.route,
        applicationDate: v.applicationDate,
        milkWithholdDays: v.milkWithholdDays,
        meatWithholdDays: v.meatWithholdDays,
      });
      toast.ok(isQueued(res) ? OFFLINE_MSG : `${v.vaccine} aplicada a ${animalLabel(animal)}.`);
      onDone();
    } catch (e) {
      toast.error(errMsg(e, 'No pude guardar la vacuna.'));
    }
  }

  return (
    <QuickForm onSubmit={handleSubmit(submit)} pending={registerVaccination.isPending} onBack={onBack}>
      <Field label="Vacuna *" error={errors.vaccine?.message}>
        <Input autoFocus placeholder="Fiebre aftosa" {...register('vaccine')} />
      </Field>
      <Pair>
        <Field label="Dosis (ml) *" error={errors.doseMl?.message}>
          <Input type="number" step="0.1" inputMode="decimal" {...register('doseMl')} />
        </Field>
        <Field label="Vía *" error={errors.route?.message}>
          <Select {...register('route')}>
            {ROUTES.map((r) => (
              <option key={r} value={r}>{r}</option>
            ))}
          </Select>
        </Field>
      </Pair>
      <Pair>
        <Field label="Fecha *" error={errors.applicationDate?.message}>
          <Input type="date" {...register('applicationDate')} />
        </Field>
        <Field label="Lote del frasco">
          <Input placeholder="Opcional" {...register('lotNumber')} />
        </Field>
      </Pair>
      <Pair>
        <Field label="Retiro leche (días)">
          <Input type="number" min="0" inputMode="numeric" {...register('milkWithholdDays')} />
        </Field>
        <Field label="Retiro carne (días)">
          <Input type="number" min="0" inputMode="numeric" {...register('meatWithholdDays')} />
        </Field>
      </Pair>
    </QuickForm>
  );
}

// ─── Tratamiento ─────────────────────────────────────────────────────────────

const treatmentSchema = z.object({
  diagnosis: z.string().min(2, 'Requerido').max(255),
  medication: z.string().min(2, 'Requerido').max(255),
  doseMl: numberField('Dosis inválida', 500),
  route: z.string().min(2, 'Requerido'),
  durationDays: numberField('Mínimo 1 día', 120),
  startDate: z.string().min(8, 'Fecha requerida'),
  milkWithholdDays: optionalNumber,
  meatWithholdDays: optionalNumber,
});
type TreatmentValues = z.infer<typeof treatmentSchema>;

function TreatmentForm({ animal, onDone, onBack }: FormProps) {
  const registerTreatment = useRegisterTreatment();
  const { register, handleSubmit, formState: { errors } } = useForm<TreatmentValues>({
    resolver: zodResolver(treatmentSchema),
    defaultValues: { startDate: todayLocalISO(), route: ROUTES[1], durationDays: 1, doseMl: 1 },
  });

  async function submit(v: TreatmentValues) {
    if (!animal) return;
    try {
      const res = await registerTreatment.mutateAsync({
        animalId: animal.id,
        diagnosis: v.diagnosis,
        medication: v.medication,
        doseMl: v.doseMl,
        route: v.route,
        durationDays: v.durationDays,
        startDate: v.startDate,
        milkWithholdDays: v.milkWithholdDays,
        meatWithholdDays: v.meatWithholdDays,
      });
      toast.ok(isQueued(res) ? OFFLINE_MSG : `Tratamiento apuntado para ${animalLabel(animal)}.`);
      onDone();
    } catch (e) {
      toast.error(errMsg(e, 'No pude guardar el tratamiento.'));
    }
  }

  return (
    <QuickForm onSubmit={handleSubmit(submit)} pending={registerTreatment.isPending} onBack={onBack}>
      <Field label="Qué tiene *" error={errors.diagnosis?.message}>
        <Input autoFocus placeholder="Mastitis" {...register('diagnosis')} />
      </Field>
      <Field label="Droga *" error={errors.medication?.message}>
        <Input placeholder="Oxitetraciclina" {...register('medication')} />
      </Field>
      <Pair>
        <Field label="Dosis (ml) *" error={errors.doseMl?.message}>
          <Input type="number" step="0.1" inputMode="decimal" {...register('doseMl')} />
        </Field>
        <Field label="Vía *" error={errors.route?.message}>
          <Select {...register('route')}>
            {ROUTES.map((r) => (
              <option key={r} value={r}>{r}</option>
            ))}
          </Select>
        </Field>
      </Pair>
      <Pair>
        <Field label="Días *" error={errors.durationDays?.message}>
          <Input type="number" min="1" inputMode="numeric" {...register('durationDays')} />
        </Field>
        <Field label="Empieza *" error={errors.startDate?.message}>
          <Input type="date" {...register('startDate')} />
        </Field>
      </Pair>
      <Pair>
        <Field label="Retiro leche (días)">
          <Input type="number" min="0" inputMode="numeric" {...register('milkWithholdDays')} />
        </Field>
        <Field label="Retiro carne (días)">
          <Input type="number" min="0" inputMode="numeric" {...register('meatWithholdDays')} />
        </Field>
      </Pair>
    </QuickForm>
  );
}

// ─── Ordeño ──────────────────────────────────────────────────────────────────

const SHIFTS: { value: string; label: string }[] = [
  { value: 'AM', label: 'Mañana' },
  { value: 'PM', label: 'Tarde' },
  { value: 'THIRD', label: 'Tercer ordeño' },
];

const milkSchema = z.object({
  liters: numberField('Litros inválidos', 120),
  shift: z.string().min(2),
  sessionDate: z.string().min(8, 'Fecha requerida'),
});
type MilkValues = z.infer<typeof milkSchema>;

function MilkForm({ farmId, animal, onDone, onBack }: FormProps) {
  const qc = useQueryClient();
  const { data: sessions } = useSessions(farmId);
  const [saving, setSaving] = useState(false);
  const { register, handleSubmit, formState: { errors } } = useForm<MilkValues>({
    resolver: zodResolver(milkSchema),
    // Antes de mediodía se ordeña de mañana; después, de tarde. Acertar el
    // turno el 90 % de las veces ahorra un toque en cada vaca.
    defaultValues: { sessionDate: todayLocalISO(), shift: new Date().getHours() < 12 ? 'AM' : 'PM' },
  });

  async function submit(v: MilkValues) {
    if (!animal) return;
    setSaving(true);
    try {
      const open = (sessions ?? []).find(
        (s) => s.status === 'OPEN' && s.sessionDate.slice(0, 10) === v.sessionDate && s.shift === v.shift,
      );
      let sessionId = open?.id ?? null;

      if (!sessionId) {
        // Sin señal también: el turno se abre en el teléfono y sube primero
        // que estos litros (ver abrirTurno).
        try {
          sessionId = (await abrirTurno(qc, farmId, { sessionDate: v.sessionDate, shift: v.shift })).id;
        } catch (e) {
          toast.error(errMsg(e, 'No pude abrir el turno de ordeño.'));
          return;
        }
      }

      const res = await offlineCapablePost(
        `/milk/sessions/${sessionId}/records`,
        { records: [{ animalId: animal.id, liters: v.liters }] },
        { label: `Ordeño ${v.liters} L`, invalidate: ['milk', 'animals', 'animal'] },
      );
      qc.invalidateQueries({ queryKey: ['milk'] });
      toast.ok(
        isQueued(res) ? OFFLINE_MSG : `${v.liters} L de ${animalLabel(animal)} apuntados en el turno.`,
      );
      onDone();
    } catch (e) {
      toast.error(errMsg(e, 'No pude apuntar el ordeño.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <QuickForm onSubmit={handleSubmit(submit)} pending={saving} onBack={onBack}>
      <Pair>
        <Field label="Litros *" error={errors.liters?.message}>
          <Input type="number" step="0.1" inputMode="decimal" autoFocus {...register('liters')} />
        </Field>
        <Field label="Turno *">
          <Select {...register('shift')}>
            {SHIFTS.map((s) => (
              <option key={s.value} value={s.value}>{s.label}</option>
            ))}
          </Select>
        </Field>
      </Pair>
      <Field label="Fecha *" error={errors.sessionDate?.message}>
        <Input type="date" {...register('sessionDate')} />
      </Field>
      <p className="text-sm text-muted-foreground">
        Si el turno no está abierto se abre solo. Los litros entran en la misma sesión que ve la
        pantalla de Ordeño.
      </p>
    </QuickForm>
  );
}

// ─── Celo o servicio ─────────────────────────────────────────────────────────

const heatSchema = z.object({
  eventType: z.enum(['HEAT', 'INSEMINATION', 'NATURAL_MATING']),
  eventDate: z.string().min(8, 'Fecha requerida'),
  sireReference: z.string().max(120).optional().or(z.literal('')),
  technician: z.string().max(120).optional().or(z.literal('')),
});
type HeatValues = z.infer<typeof heatSchema>;

function HeatForm({ animal, onDone, onBack }: FormProps) {
  const registerEvent = useRegisterReproductiveEvent();
  const { register, handleSubmit, watch, formState: { errors } } = useForm<HeatValues>({
    resolver: zodResolver(heatSchema),
    defaultValues: { eventType: 'HEAT', eventDate: todayLocalISO() },
  });
  const eventType = watch('eventType');
  const isService = eventType !== 'HEAT';

  async function submit(v: HeatValues) {
    if (!animal) return;
    try {
      const res = await registerEvent.mutateAsync({
        animalId: animal.id,
        eventType: v.eventType,
        eventDate: v.eventDate,
        sireReference: v.sireReference || undefined,
        technician: v.technician || undefined,
      });
      const label =
        v.eventType === 'HEAT' ? 'Celo' : v.eventType === 'INSEMINATION' ? 'Inseminación' : 'Monta';
      toast.ok(isQueued(res) ? OFFLINE_MSG : `${label} apuntada para ${animalLabel(animal)}.`);
      onDone();
    } catch (e) {
      toast.error(errMsg(e, 'No pude guardar el evento.'));
    }
  }

  return (
    <QuickForm onSubmit={handleSubmit(submit)} pending={registerEvent.isPending} onBack={onBack}>
      <Pair>
        <Field label="Qué pasó *">
          <Select autoFocus {...register('eventType')}>
            <option value="HEAT">Entró en celo</option>
            <option value="INSEMINATION">Inseminación</option>
            <option value="NATURAL_MATING">Monta natural</option>
          </Select>
        </Field>
        <Field label="Fecha *" error={errors.eventDate?.message}>
          <Input type="date" {...register('eventDate')} />
        </Field>
      </Pair>
      {isService && (
        <Pair>
          <Field label="Toro o pajilla">
            <Input placeholder="Opcional" {...register('sireReference')} />
          </Field>
          <Field label="Quién lo hizo">
            <Input placeholder="Opcional" {...register('technician')} />
          </Field>
        </Pair>
      )}
    </QuickForm>
  );
}

// ─── Parto ───────────────────────────────────────────────────────────────────

const birthSchema = z.object({
  eventDate: z.string().min(8, 'Fecha requerida'),
  birthType: z.string(),
  calfSex: z.enum(['FEMALE', 'MALE', 'NONE']),
  calfWeightKg: optionalNumber,
  calfAlive: z.boolean(),
  openLactation: z.boolean(),
});
type BirthValues = z.infer<typeof birthSchema>;

function BirthForm({ animal, onDone, onBack }: FormProps) {
  const registerEvent = useRegisterReproductiveEvent();
  const [saving, setSaving] = useState(false);
  const { register, handleSubmit, watch, formState: { errors } } = useForm<BirthValues>({
    resolver: zodResolver(birthSchema),
    defaultValues: {
      eventDate: todayLocalISO(),
      birthType: 'Normal',
      calfSex: 'FEMALE',
      calfAlive: true,
      openLactation: true,
    },
  });
  const calfSex = watch('calfSex');

  async function submit(v: BirthValues) {
    if (!animal) return;
    setSaving(true);
    try {
      // El evento de parto ya crea la cría en el hato (reproduction.service);
      // aquí solo decidimos si además se le abre la lactancia a la madre, que
      // es lo que la hace aparecer en la lista de Ordeño.
      const res = await registerEvent.mutateAsync({
        animalId: animal.id,
        eventType: 'BIRTH',
        eventDate: v.eventDate,
        birthType: v.birthType,
        calves:
          v.calfSex === 'NONE'
            ? undefined
            : [{ sex: v.calfSex, weightKg: v.calfWeightKg, alive: v.calfAlive }],
      });

      let lactationQueued = false;
      if (v.openLactation) {
        const lac = await offlineCapablePost(
          '/milk/lactations',
          { animalId: animal.id, calvingDate: v.eventDate },
          { label: `Lactancia de ${animalLabel(animal)}`, invalidate: ['milk', 'animals', 'animal'] },
        );
        lactationQueued = isQueued(lac);
      }

      toast.ok(
        isQueued(res) || lactationQueued
          ? OFFLINE_MSG
          : `Parto de ${animalLabel(animal)} apuntado${v.openLactation ? ' y lactancia abierta' : ''}.`,
      );
      onDone();
    } catch (e) {
      toast.error(errMsg(e, 'No pude guardar el parto.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <QuickForm onSubmit={handleSubmit(submit)} pending={saving || registerEvent.isPending} onBack={onBack}>
      <Pair>
        <Field label="Fecha del parto *" error={errors.eventDate?.message}>
          <Input type="date" autoFocus {...register('eventDate')} />
        </Field>
        <Field label="Cómo fue">
          <Select {...register('birthType')}>
            <option value="Normal">Normal</option>
            <option value="Distócico">Con ayuda</option>
          </Select>
        </Field>
      </Pair>
      <Pair>
        <Field label="Cría">
          <Select {...register('calfSex')}>
            <option value="FEMALE">Hembra</option>
            <option value="MALE">Macho</option>
            <option value="NONE">No registrar cría</option>
          </Select>
        </Field>
        <Field label="Peso al nacer (kg)">
          <Input
            type="number"
            step="0.1"
            inputMode="decimal"
            disabled={calfSex === 'NONE'}
            {...register('calfWeightKg')}
          />
        </Field>
      </Pair>
      {calfSex !== 'NONE' && (
        <label className="flex items-center gap-3 text-base text-foreground">
          <input type="checkbox" className="h-5 w-5 accent-primary" {...register('calfAlive')} />
          La cría nació viva
        </label>
      )}
      <label className="flex items-center gap-3 text-base text-foreground">
        <input type="checkbox" className="h-5 w-5 accent-primary" {...register('openLactation')} />
        Empezar la lactancia (aparece en Ordeño)
      </label>
    </QuickForm>
  );
}

// ─── Venta ───────────────────────────────────────────────────────────────────

const SALE_TYPES: { value: string; label: string; unit: string }[] = [
  { value: 'MILK', label: 'Leche', unit: 'L' },
  { value: 'LIVE_CATTLE', label: 'Animal en pie', unit: 'kg' },
  { value: 'BREEDING_ANIMAL', label: 'Reproductor', unit: 'cabeza' },
  { value: 'CARCASS', label: 'Canal', unit: 'kg' },
  { value: 'OTHER', label: 'Otra cosa', unit: 'unidad' },
];

const saleSchema = z.object({
  saleType: z.enum(['MILK', 'LIVE_CATTLE', 'BREEDING_ANIMAL', 'CARCASS', 'OTHER']),
  quantity: numberField('Cantidad inválida', 1_000_000),
  unit: z.string().min(1, 'Requerido').max(20),
  unitPrice: numberField('Precio inválido', 1_000_000_000),
  saleDate: z.string().min(8, 'Fecha requerida'),
  counterpartyId: z.string().optional().or(z.literal('')),
});
type SaleValues = z.infer<typeof saleSchema>;

function SaleForm({ farmId, animal, onDone, onBack }: FormProps) {
  const qc = useQueryClient();
  const { data: counterparties } = useCounterparties();
  const [saving, setSaving] = useState(false);
  const { register, handleSubmit, watch, setValue, formState: { errors } } = useForm<SaleValues>({
    resolver: zodResolver(saleSchema),
    defaultValues: {
      saleType: animal ? 'LIVE_CATTLE' : 'MILK',
      unit: animal ? 'kg' : 'L',
      saleDate: todayLocalISO(),
      counterpartyId: '',
    },
  });

  const saleType = watch('saleType');
  const quantity = Number(watch('quantity')) || 0;
  const unitPrice = Number(watch('unitPrice')) || 0;
  const total = quantity * unitPrice;
  // Vender un animal lo saca del inventario (salvo si es reproductor).
  const retiresAnimal = !!animal && saleType !== 'MILK' && saleType !== 'OTHER' && saleType !== 'BREEDING_ANIMAL';

  // La unidad sigue al tipo de venta: nadie vende leche en cabezas.
  useEffect(() => {
    const def = SALE_TYPES.find((t) => t.value === saleType);
    if (def) setValue('unit', def.unit);
  }, [saleType, setValue]);

  const clients = (counterparties ?? []).filter((c) => c.kind !== 'SUPPLIER');

  async function submit(v: SaleValues) {
    setSaving(true);
    try {
      const linkAnimal = !!animal && v.saleType !== 'MILK' && v.saleType !== 'OTHER';
      const res = await offlineCapablePost(
        '/sales',
        {
          farmId,
          saleType: v.saleType,
          saleDate: v.saleDate,
          quantity: v.quantity,
          unit: v.unit,
          unitPrice: v.unitPrice,
          totalAmount: v.quantity * v.unitPrice,
          counterpartyId: v.counterpartyId || undefined,
          items:
            linkAnimal && animal
              ? [
                  {
                    animalId: animal.id,
                    description: animalLabel(animal),
                    unitPrice: v.unitPrice,
                    totalAmount: v.quantity * v.unitPrice,
                  },
                ]
              : undefined,
        },
        {
          label: `Venta ${formatCurrency(v.quantity * v.unitPrice)}`,
          invalidate: ['sales', 'profitability', 'animals', 'animal', 'financial-movements', 'cashflow'],
        },
      );
      ['sales', 'profitability', 'animals', 'financial-movements', 'cashflow'].forEach((k) =>
        qc.invalidateQueries({ queryKey: [k] }),
      );
      toast.ok(
        isQueued(res)
          ? OFFLINE_MSG
          : `Venta de ${formatCurrency(v.quantity * v.unitPrice)} registrada.`,
      );
      onDone();
    } catch (e) {
      toast.error(errMsg(e, 'No pude registrar la venta.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <QuickForm onSubmit={handleSubmit(submit)} pending={saving} onBack={onBack}>
      <Pair>
        <Field label="Qué vendes *">
          <Select autoFocus {...register('saleType')}>
            {SALE_TYPES.map((t) => (
              <option key={t.value} value={t.value}>{t.label}</option>
            ))}
          </Select>
        </Field>
        <Field label="Fecha *" error={errors.saleDate?.message}>
          <Input type="date" {...register('saleDate')} />
        </Field>
      </Pair>
      <Pair>
        <Field label="Cantidad *" error={errors.quantity?.message}>
          <Input type="number" step="0.01" inputMode="decimal" {...register('quantity')} />
        </Field>
        <Field label="Unidad *" error={errors.unit?.message}>
          <Input {...register('unit')} />
        </Field>
      </Pair>
      <Pair>
        <Field label="Precio por unidad *" error={errors.unitPrice?.message}>
          <MoneyInput {...register('unitPrice')} />
        </Field>
        <Field label="Cliente">
          <Select {...register('counterpartyId')}>
            <option value="">Sin cliente</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>{c.legalName}</option>
            ))}
          </Select>
        </Field>
      </Pair>
      <div className="rounded-xl bg-secondary p-3">
        <p className="text-base font-semibold text-foreground">
          Total: {formatCurrency(total)} <span className="font-normal text-muted-foreground">(sin IVA)</span>
        </p>
        {retiresAnimal && animal && (
          <p className="mt-1 text-sm text-muted-foreground">
            Al guardar, {animalLabel(animal)} sale del inventario del hato.
          </p>
        )}
      </div>
    </QuickForm>
  );
}

// ─── Nuevo animal ────────────────────────────────────────────────────────────

const newAnimalSchema = z
  .object({
    officialTag: z.string().max(50).optional().or(z.literal('')),
    name: z.string().max(100).optional().or(z.literal('')),
    sex: z.enum(['FEMALE', 'MALE']),
    breed: z.string().max(100).optional().or(z.literal('')),
    birthDate: z.string().optional().or(z.literal('')),
  })
  // Un animal sin chapeta ni nombre es imposible de encontrar después.
  .refine((v) => !!(v.officialTag || v.name), {
    message: 'Pon al menos la chapeta o el nombre',
    path: ['officialTag'],
  });
type NewAnimalValues = z.infer<typeof newAnimalSchema>;

function NewAnimalForm({ farmId, epc, onDone, onBack }: FormProps) {
  const qc = useQueryClient();
  const [saving, setSaving] = useState(false);
  const { register, handleSubmit, formState: { errors } } = useForm<NewAnimalValues>({
    resolver: zodResolver(newAnimalSchema),
    // Llegando desde una chapeta electrónica desconocida, el número del lector
    // es la chapeta: escribirlo a mano con el animal en la manga es donde se
    // equivoca un dígito.
    defaultValues: { sex: 'FEMALE', officialTag: epc ? normalizarEpc(epc) : undefined },
  });

  async function submit(v: NewAnimalValues) {
    setSaving(true);
    try {
      const { animal, queued } = await crearAnimal(qc, farmId, {
        officialTag: v.officialTag || undefined,
        name: v.name || undefined,
        sex: v.sex,
        breed: v.breed || undefined,
        birthDate: v.birthDate || undefined,
      });
      let chapetaEnCola = false;
      if (epc) {
        // La chapeta electrónica se asigna detrás del alta: la cola no la
        // manda antes porque menciona el id provisional del animal.
        const epcNorm = normalizarEpc(epc);
        const r = await offlineCapablePost(
          '/rfid/tags/assign',
          { epc: epcNorm, animalId: animal.id, tagType: 'EAR_ELECTRONIC' },
          { label: `Chapeta ${epcNorm} a ${v.officialTag || v.name}`, invalidate: ['rfid'] },
        );
        chapetaEnCola = isQueued(r);
        qc.setQueryData<TagIndexEntry[]>(['rfid', 'tag-index', farmId], (prev) => [
          ...(prev ?? []).filter((t) => t.epc !== epcNorm),
          { epc: epcNorm, animalId: animal.id },
        ]);
      }
      if (!queued) qc.invalidateQueries({ queryKey: ['animals'] });
      toast.ok(queued || chapetaEnCola ? OFFLINE_MSG : `${v.officialTag || v.name} entró al hato.`);
      onDone();
    } catch (e) {
      toast.error(errMsg(e, 'No pude dar de alta el animal.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <QuickForm onSubmit={handleSubmit(submit)} pending={saving} onBack={onBack}>
      <Pair>
        <Field label="Chapeta" error={errors.officialTag?.message}>
          <Input autoFocus data-rfid-capture="true" placeholder="CO-0453" {...register('officialTag')} />
        </Field>
        <Field label="Nombre">
          <Input placeholder="Lucera" {...register('name')} />
        </Field>
      </Pair>
      <Pair>
        <Field label="Sexo *">
          <Select {...register('sex')}>
            <option value="FEMALE">Hembra</option>
            <option value="MALE">Macho</option>
          </Select>
        </Field>
        <Field label="Nacimiento">
          <Input type="date" {...register('birthDate')} />
        </Field>
      </Pair>
      <Field label="Raza">
        <Input placeholder="Brahman" {...register('breed')} />
      </Field>
    </QuickForm>
  );
}
