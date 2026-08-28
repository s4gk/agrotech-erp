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
import { parseLocalDate, todayLocalISO } from '@/lib/dates';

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
        title="Peritajes"
        description="Dictámenes técnicos: valuación, mortalidad, garantía bancaria. Forms dinámicos por tipo."
        actions={
          <Button onClick={() => setShowForm((v) => !v)}>
            <Plus className="h-4 w-4" />
            Nuevo peritaje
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
          placeholder="Buscar por número, perito o tipo…"
          className="pl-9"
        />
      </div>

      {isLoading ? (
        <Card className="p-6 text-center text-sm text-muted-foreground">Cargando…</Card>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title={
            peritajes.length === 0
              ? 'Aún no hay peritajes registrados.'
              : 'Sin resultados para tu búsqueda.'
          }
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="grid grid-cols-[1fr_2fr_1.5fr_1fr_1fr_auto] gap-3 border-b border-border bg-muted/50 px-4 py-2.5 text-xs font-semibold uppercase text-muted-foreground">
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
              className="grid grid-cols-[1fr_2fr_1.5fr_1fr_1fr_auto] items-center gap-3 border-b border-border/60 px-4 py-3 text-sm last:border-0 hover:bg-muted/50"
            >
              <Link
                to={`/peritajes/${p.id}`}
                className="font-medium text-foreground hover:text-primary"
              >
                {p.peritajeNumber}
              </Link>
              <span className="truncate text-sm text-muted-foreground">
                {p.schema?.name ?? '—'}
              </span>
              <span className="truncate text-sm text-muted-foreground">{p.peritoName}</span>
              <span className="text-sm text-muted-foreground">
                {parseLocalDate(p.peritajeDate).toLocaleDateString('es-CO')}
              </span>
              <Badge variant={STATUS_VARIANTS[p.status]} className="w-fit">
                {STATUS_LABELS[p.status]}
              </Badge>
              <div className="flex gap-1">
                <Button asChild variant="outline" size="sm">
                  <Link to={`/peritajes/${p.id}`}>Ver</Link>
                </Button>
                <button
                  onClick={() => deleteMutation.mutate(p.id)}
                  className={cn(iconActionClass, 'text-muted-foreground/50 hover:text-destructive')}
                  title="Eliminar"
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
        alert(`La foto "${f.name}" supera 5 MB. Comprímela antes de subirla.`);
        continue;
      }
      await handlePhotoFile(f);
    }
    e.target.value = '';
  }

  function removePhoto(idx: number) {
    setPhotos((prev) => prev.filter((_, i) => i !== idx));
  }

  function validate(): { ok: boolean; missing: string[] } {
    if (!schema) return { ok: false, missing: ['schema'] };
    const missing: string[] = [];
    for (const section of schema.sections) {
      for (const field of section.fields) {
        if (field.required) {
          const v = responses[field.name];
          if (v === undefined || v === null || v === '') {
            missing.push(field.label);
          }
        }
      }
    }
    return { ok: missing.length === 0, missing };
  }

  async function handleSubmit(targetStatus: 'DRAFT' | 'COMPLETED' | 'SIGNED') {
    setSavingStatus(targetStatus);
    if (targetStatus !== 'DRAFT') {
      const { ok, missing } = validate();
      if (!ok) {
        alert(`Faltan campos obligatorios:\n• ${missing.join('\n• ')}`);
        return;
      }
    }
    if (targetStatus === 'SIGNED' && !signature) {
      alert('Debes firmar antes de marcar como Firmado.');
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
  }

  return (
    <Card className="space-y-5 p-5">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold text-foreground">Nuevo peritaje</h2>
        <button
          onClick={onClose}
          aria-label="Cerrar"
          className={cn(iconActionClass, 'text-muted-foreground hover:text-foreground')}
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Field label="Tipo de peritaje *">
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
            <Field label="N° peritaje *">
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
              <h3 className="mb-3 text-sm font-semibold text-foreground">{section.title}</h3>
              <div className="grid grid-cols-2 gap-3">
                {section.fields.map((field) => (
                  <DynamicField
                    key={field.name}
                    field={field}
                    value={responses[field.name]}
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
              Fotos del peritaje ({photos.length})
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
                    <img src={p.dataUrl} alt="" className="h-24 w-full object-cover" />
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
          <SignaturePad value={signature} onChange={setSignature} />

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
                'No se pudo guardar el peritaje.'}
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
  onChange,
}: {
  field: PeritajeField;
  value: unknown;
  onChange: (v: unknown) => void;
}) {
  const colSpan = field.type === 'textarea' ? 'col-span-2' : '';

  return (
    <Field
      className={colSpan}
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
