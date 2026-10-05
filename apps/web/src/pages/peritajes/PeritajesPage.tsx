import { useEffect, useMemo, useState } from 'react';
import { cn } from '@/lib/utils';
import { Link } from 'react-router-dom';
import {
  Plus,
  Search,
  Camera,
  X,
  ClipboardList,
  FileText,
  CheckCircle2,
  PenLine,
} from 'lucide-react';
import {
  usePeritajes,
  usePeritajeSchemas,
  useNextPeritajeNumber,
  useCreatePeritaje,
  useDeletePeritaje,
  type PeritajeField,
  type PeritajeSchema,
  type PeritajePhoto,
} from '@/hooks/usePeritajes';
import { useAuthStore } from '@/store/auth.store';
import { useFarms } from '@/hooks/useFarms';
import { SignaturePad } from '@/components/peritajes/SignaturePad';
import { PageContainer, PageHeader } from '@/components/ui/page';
import { Card } from '@/components/ui/card';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { Button, iconActionClass } from '@/components/ui/button';
import { Input, Select, Textarea, Field, Label } from '@/components/ui/input';
import { toast } from '@/components/ui/toast';
import { useConfirm } from '@/components/ui/confirm-dialog';
import { LoadingCard } from '@/components/ui/loading';
import { parseLocalDate, todayLocalISO } from '@/lib/dates';
import { ImagenProtegida } from '@/lib/archivos';

const STATUS_VARIANTS: Record<string, BadgeProps['variant']> = {
  DRAFT: 'neutral',
  COMPLETED: 'warning',
  SIGNED: 'success',
  CANCELLED: 'danger',
};

const STATUS_LABELS: Record<string, string> = {
  DRAFT: 'Borrador',
  COMPLETED: 'Completado',
  SIGNED: 'Firmado',
  CANCELLED: 'Cancelado',
};

export function PeritajesPage() {
  const { currentOrganizationId } = useAuthStore();
  const [showForm, setShowForm] = useState(false);
  const [search, setSearch] = useState('');

  const { data: schemas = [] } = usePeritajeSchemas();
  const { data: peritajes = [], isLoading } = usePeritajes();
  const deleteMutation = useDeletePeritaje();
  const { data: farms = [] } = useFarms(currentOrganizationId);
  const confirm = useConfirm();

  // Un peritaje es un documento firmado: se pregunta con el número delante
  // para que no se borre el equivocado de una lista de veinte.
  async function handleDelete(p: { id: string; peritajeNumber: string; status: string }) {
    const ok = await confirm({
      title: `¿Borrar el acta ${p.peritajeNumber}?`,
      description:
        p.status === 'SIGNED'
          ? 'Está firmado. Se perderán las respuestas, las fotos y la firma.'
          : 'Se perderán las respuestas y las fotos.',
      confirmLabel: 'Borrar',
      destructive: true,
    });
    if (!ok) return;
    try {
      await deleteMutation.mutateAsync(p.id);
      toast.ok(`Se borró el acta ${p.peritajeNumber}.`);
    } catch {
      toast.error(`No se pudo borrar el acta ${p.peritajeNumber}.`);
    }
  }

  const filtered = useMemo(() => {
    if (!search) return peritajes;
    const q = search.toLowerCase();
    return peritajes.filter(
      (p) =>
        p.peritajeNumber.toLowerCase().includes(q) ||
        p.peritoName.toLowerCase().includes(q) ||
        (p.schema?.name ?? '').toLowerCase().includes(q),
    );
  }, [peritajes, search]);

  return (
    <PageContainer>
      <PageHeader
        icon={ClipboardList}
        title="Actas"
        description="Actas técnicas firmadas: avalúo, mortalidad, garantía bancaria. Cada tipo pide lo suyo."
        actions={
          <Button onClick={() => setShowForm((v) => !v)}>
            <Plus className="h-4 w-4" />
            Nueva acta
          </Button>
        }
      />

      {showForm && (
        <CreatePeritajeForm
          schemas={schemas}
          farms={farms.map((f) => ({ id: f.id, name: f.name }))}
          onClose={() => setShowForm(false)}
        />
      )}

      <div className="relative max-w-md">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar por número, perito o tipo de acta…"
          className="pl-9"
        />
      </div>

      {isLoading ? (
        <LoadingCard label="Cargando las actas…" />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title={
            peritajes.length === 0
              ? 'Aún no hay actas registradas.'
              : 'Sin resultados para tu búsqueda.'
          }
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="hidden gap-3 border-b border-border bg-muted/50 px-4 py-2.5 text-xs font-semibold uppercase text-muted-foreground md:grid md:grid-cols-[1fr_2fr_1.5fr_1fr_1fr_auto]">
            <span>Número</span>
            <span>Tipo</span>
            <span>Perito</span>
            <span>Fecha</span>
            <span>Estado</span>
            <span>Acción</span>
          </div>
          {filtered.map((p) => (
            <div
              key={p.id}
              className="fila-tabla gap-3 border-b border-border/60 px-4 py-3 text-sm last:border-0 hover:bg-muted/50 md:grid md:grid-cols-[1fr_2fr_1.5fr_1fr_1fr_auto] md:items-center"
            >
              <Link
                to={`/peritajes/${p.id}`}
                className="font-semibold text-foreground hover:text-primary"
              >
                {p.peritajeNumber}
              </Link>
              <span data-col="Tipo" className="truncate text-sm text-muted-foreground">
                {p.schema?.name ?? '—'}
              </span>
              <span data-col="Perito" className="truncate text-sm text-muted-foreground">
                {p.peritoName}
              </span>
              <span data-col="Fecha" className="text-sm text-muted-foreground">
                {parseLocalDate(p.peritajeDate).toLocaleDateString('es-CO')}
              </span>
              <span data-col="Estado">
                <Badge variant={STATUS_VARIANTS[p.status]} className="w-fit">
                  {STATUS_LABELS[p.status]}
                </Badge>
              </span>
              <div className="flex justify-end gap-1 md:justify-start">
                <Button asChild variant="outline" size="sm">
                  <Link to={`/peritajes/${p.id}`}>Ver</Link>
                </Button>
                <button
                  onClick={() => void handleDelete(p)}
                  className={cn(iconActionClass, 'text-muted-foreground/50 hover:text-destructive')}
                  title="Eliminar"
                  aria-label={`Eliminar el acta ${p.peritajeNumber}`}
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>
          ))}
        </Card>
      )}
    </PageContainer>
  );
}

// ─── Create form ─────────────────────────────────────────────────────────────

function CreatePeritajeForm({
  schemas,
  farms,
  onClose,
}: {
  schemas: PeritajeSchema[];
  farms: Array<{ id: string; name: string }>;
  onClose: () => void;
}) {
  const [schemaId, setSchemaId] = useState<string>('');
  const [farmId, setFarmId] = useState<string>('');
  const [peritajeNumber, setPeritajeNumber] = useState('');
  const [peritoName, setPeritoName] = useState('');
  const [peritoTaxId, setPeritoTaxId] = useState('');
  const [peritajeDate, setPeritajeDate] = useState(todayLocalISO());
  const [responses, setResponses] = useState<Record<string, unknown>>({});
  const [photos, setPhotos] = useState<PeritajePhoto[]>([]);
  const [signature, setSignature] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const [savingStatus, setSavingStatus] = useState<'DRAFT' | 'COMPLETED' | 'SIGNED'>('COMPLETED');
  // Los obligatorios que faltaron en el último intento de guardar. Antes esto
  // era un alert() con una lista de nombres: había que memorizarla, cerrarla y
  // buscar los campos a ojo. Ahora se marcan en su sitio.
  const [missingFields, setMissingFields] = useState<string[]>([]);
  const [signatureMissing, setSignatureMissing] = useState(false);

  const createMutation = useCreatePeritaje();
  const nextNumber = useNextPeritajeNumber(true);
  useEffect(() => {
    if (nextNumber.data?.suggested && !peritajeNumber) {
      setPeritajeNumber(nextNumber.data.suggested);
    }
  }, [nextNumber.data, peritajeNumber]);

  const schema = useMemo(() => schemas.find((s) => s.id === schemaId), [schemas, schemaId]);

  function setResponse(name: string, value: unknown) {
    setResponses((prev) => ({ ...prev, [name]: value }));
    setMissingFields((prev) => (prev.includes(name) ? prev.filter((n) => n !== name) : prev));
  }

  async function handlePhotoFile(file: File, caption?: string) {
    const reader = new FileReader();
    return new Promise<void>((resolve) => {
      reader.onload = () => {
        const dataUrl = reader.result as string;
        setPhotos((prev) => [
          ...prev,
          { dataUrl, caption, addedAt: new Date().toISOString() },
        ]);
        resolve();
      };
      reader.readAsDataURL(file);
    });
  }

  async function handleFilesInput(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    for (const f of files) {
      if (f.size > 5 * 1024 * 1024) {
        toast.error(`La foto "${f.name}" pesa más de 5 MB. Tómala con menos calidad o comprímela.`);
        continue;
      }
      await handlePhotoFile(f);
    }
    e.target.value = '';
  }

  function removePhoto(idx: number) {
    setPhotos((prev) => prev.filter((_, i) => i !== idx));
  }

  function validate(): { ok: boolean; names: string[]; labels: string[] } {
    if (!schema) return { ok: false, names: [], labels: [] };
    const names: string[] = [];
    const labels: string[] = [];
    for (const section of schema.sections) {
      for (const field of section.fields) {
        if (field.required) {
          const v = responses[field.name];
          if (v === undefined || v === null || v === '') {
            names.push(field.name);
            labels.push(field.label);
          }
        }
      }
    }
    return { ok: names.length === 0, names, labels };
  }

  async function handleSubmit(targetStatus: 'DRAFT' | 'COMPLETED' | 'SIGNED') {
    setSavingStatus(targetStatus);
    if (targetStatus !== 'DRAFT') {
      const { ok, names, labels } = validate();
      setMissingFields(names);
      if (!ok) {
        toast.error(
          labels.length === 1
            ? `Falta llenar "${labels[0]}".`
            : `Faltan ${labels.length} campos obligatorios: ${labels.slice(0, 3).join(', ')}${labels.length > 3 ? '…' : ''}.`,
        );
        return;
      }
    }
    setSignatureMissing(targetStatus === 'SIGNED' && !signature);
    if (targetStatus === 'SIGNED' && !signature) {
      toast.error('Firma en el recuadro antes de guardar como firmado.');
      return;
    }
    await createMutation.mutateAsync({
      schemaId,
      farmId: farmId || undefined,
      peritajeNumber,
      peritoName,
      peritoTaxId: peritoTaxId || undefined,
      peritajeDate,
      responses,
      photos,
      signature: signature ?? undefined,
      status: targetStatus,
      notes: notes || undefined,
    });
    onClose();
    toast.ok(
      targetStatus === 'DRAFT'
        ? `Borrador ${peritajeNumber} guardado.`
        : `Acta ${peritajeNumber} guardada.`,
    );
  }

  return (
    <Card className="space-y-5 p-5">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold text-foreground">Nueva acta</h2>
        <button
          onClick={onClose}
          aria-label="Cerrar"
          className={cn(iconActionClass, 'text-muted-foreground hover:text-foreground')}
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="Tipo de acta *">
          <Select
            value={schemaId}
            onChange={(e) => {
              setSchemaId(e.target.value);
              setResponses({});
            }}
          >
            <option value="">Selecciona un tipo…</option>
            {schemas.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
          {schema?.description && (
            <p className="mt-1 text-sm text-muted-foreground">{schema.description}</p>
          )}
        </Field>
        <Field label="Finca">
          <Select value={farmId} onChange={(e) => setFarmId(e.target.value)}>
            <option value="">Sin finca</option>
            {farms.map((f) => (
              <option key={f.id} value={f.id}>{f.name}</option>
            ))}
          </Select>
        </Field>
      </div>

      {!!schema && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label="N° del acta *">
              <Input
                value={peritajeNumber}
                onChange={(e) => setPeritajeNumber(e.target.value)}
                placeholder="PER-2026-0001"
              />
            </Field>
            <Field label="Fecha *">
              <Input
                type="date"
                value={peritajeDate}
                onChange={(e) => setPeritajeDate(e.target.value)}
              />
            </Field>
            <Field label="Perito *">
              <Input
                value={peritoName}
                onChange={(e) => setPeritoName(e.target.value)}
                placeholder="Dr. Juan Pérez"
              />
            </Field>
          </div>
          <Field label="CC / NIT del perito" className="max-w-xs">
            <Input
              value={peritoTaxId}
              onChange={(e) => setPeritoTaxId(e.target.value)}
            />
          </Field>

          {/* Render dinámico de secciones */}
          {schema.sections.map((section, sIdx) => (
            <div key={sIdx} className="rounded-lg border border-border bg-muted/50 p-4">
              <h3 className="text-base font-semibold mb-3 text-foreground">{section.title}</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {section.fields.map((field) => (
                  <DynamicField
                    key={field.name}
                    field={field}
                    value={responses[field.name]}
                    error={missingFields.includes(field.name) ? 'Obligatorio' : undefined}
                    onChange={(v) => setResponse(field.name, v)}
                  />
                ))}
              </div>
            </div>
          ))}

          {/* Fotos */}
          <Card className="p-4">
            <Label className="mb-2 inline-flex items-center gap-2">
              <Camera className="h-4 w-4 text-muted-foreground" />
              Fotos del acta ({photos.length})
            </Label>
            <Button asChild variant="outline" size="sm">
              <label htmlFor="photo-upload" className="cursor-pointer">
                <Plus className="h-3.5 w-3.5" />
                Adjuntar foto(s)
              </label>
            </Button>
            <input
              id="photo-upload"
              type="file"
              accept="image/*"
              multiple
              onChange={handleFilesInput}
              className="hidden"
            />
            {photos.length > 0 && (
              <div className="mt-3 grid grid-cols-3 sm:grid-cols-4 gap-2">
                {photos.map((p, i) => (
                  <div key={p.dataUrl} className="relative overflow-hidden rounded-lg border border-border">
                    <ImagenProtegida src={p.dataUrl} alt="" className="h-24 w-full object-cover" />
                    <button
                      type="button"
                      onClick={() => removePhoto(i)}
                      className="absolute right-1 top-1 flex h-8 w-8 items-center justify-center rounded-full bg-black/60 text-white"
                      aria-label="Quitar foto"
                    >
                      <X className="h-5 w-5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </Card>

          {/* Firma */}
          <div>
            <SignaturePad
              value={signature}
              onChange={(v) => {
                setSignature(v);
                if (v) setSignatureMissing(false);
              }}
            />
            {signatureMissing && (
              <p className="mt-1 text-sm text-destructive">
                Falta la firma para poder guardar como firmado.
              </p>
            )}
          </div>

          <Field label="Notas adicionales">
            <Textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
            />
          </Field>

          {createMutation.isError && (
            <p className="rounded-lg border border-destructive/20 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {((createMutation.error as { response?: { data?: { message?: string } } })?.response?.data?.message) ??
                'No se pudo guardar el acta.'}
            </p>
          )}

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={createMutation.isPending}
              onClick={() => handleSubmit('DRAFT')}
            >
              Guardar borrador
            </Button>
            <Button
              type="button"
              disabled={createMutation.isPending}
              onClick={() => handleSubmit(signature ? 'SIGNED' : 'COMPLETED')}
            >
              {createMutation.isPending && savingStatus !== 'DRAFT' ? (
                'Guardando…'
              ) : signature ? (
                <>
                  <PenLine className="h-3.5 w-3.5" />
                  Firmar y guardar
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Completar
                </>
              )}
            </Button>
          </div>
        </>
      )}
    </Card>
  );
}

function DynamicField({
  field,
  value,
  error,
  onChange,
}: {
  field: PeritajeField;
  value: unknown;
  error?: string;
  onChange: (v: unknown) => void;
}) {
  const colSpan = field.type === 'textarea' ? 'col-span-2' : '';

  return (
    <Field
      className={colSpan}
      error={error}
      label={
        <>
          {field.label}
          {field.required && <span className="text-destructive"> *</span>}
        </>
      }
    >
      {field.type === 'text' && (
        <Input
          value={(value as string) ?? ''}
          onChange={(e) => onChange(e.target.value)}
          placeholder={field.placeholder}
        />
      )}
      {field.type === 'textarea' && (
        <Textarea
          value={(value as string) ?? ''}
          onChange={(e) => onChange(e.target.value)}
          placeholder={field.placeholder}
          rows={3}
        />
      )}
      {field.type === 'number' && (
        <Input
          type="number"
          step="any"
          value={value == null ? '' : (value as number)}
          onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))}
          placeholder={field.placeholder}
        />
      )}
      {field.type === 'date' && (
        <Input
          type="date"
          value={(value as string) ?? ''}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
      {field.type === 'select' && (
        <Select
          value={(value as string) ?? ''}
          onChange={(e) => onChange(e.target.value)}
        >
          <option value="">Selecciona…</option>
          {(field.options ?? []).map((o) => (
            <option key={o} value={o}>{o}</option>
          ))}
        </Select>
      )}
      {field.type === 'boolean' && (
        <label className="inline-flex items-center gap-2 pt-2 text-sm">
          <input
            type="checkbox"
            checked={!!value}
            onChange={(e) => onChange(e.target.checked)}
            className="h-5 w-5 rounded border-input text-primary"
          />
          <span>Sí</span>
        </label>
      )}
      {field.helpText && (
        <p className="mt-1 text-sm text-muted-foreground">{field.helpText}</p>
      )}
    </Field>
  );
}

// Re-export the helper so the route file can import from one place
export { FileText as PeritajeFileIcon };
