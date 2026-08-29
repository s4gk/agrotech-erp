import { useNavigate, Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { MapPin } from 'lucide-react';
import { useAuthStore } from '@/store/auth.store';
import { useCreateFarm } from '@/hooks/useFarms';
import { PageContainer, PageHeader } from '@/components/ui/page';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input, Select, Field } from '@/components/ui/input';

const schema = z.object({
  name: z.string().min(2, 'Mínimo 2 caracteres').max(120),
  location: z.string().max(255).optional().or(z.literal('')),
  municipality: z.string().max(120).optional().or(z.literal('')),
  department: z.string().max(120).optional().or(z.literal('')),
  hectares: z
    .union([z.string(), z.number()])
    .transform((v) => (v === '' || v == null ? undefined : Number(v)))
    .refine((v) => v === undefined || (v > 0 && v < 1_000_000), 'Hectáreas inválidas')
    .optional(),
  farmType: z.enum(['DUAL_PURPOSE', 'BEEF', 'DAIRY']),
});
type FormValues = z.infer<typeof schema>;

const FARM_TYPES = [
  { value: 'DUAL_PURPOSE', label: 'Doble propósito' },
  { value: 'BEEF', label: 'Ceba' },
  { value: 'DAIRY', label: 'Lechería' },
] as const;

export function FarmFormPage() {
  const navigate = useNavigate();
  const { currentOrganizationId } = useAuthStore();
  const createFarm = useCreateFarm(currentOrganizationId);

  const { register, handleSubmit, formState: { errors } } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { farmType: 'DUAL_PURPOSE' },
  });

  async function onSubmit(values: FormValues) {
    if (!currentOrganizationId) return;
    const farm = await createFarm.mutateAsync({
      name: values.name,
      location: values.location || undefined,
      municipality: values.municipality || undefined,
      department: values.department || undefined,
      hectares: typeof values.hectares === 'number' ? values.hectares : undefined,
      farmType: values.farmType,
    });
    navigate(`/farms/${farm.id}/animals`);
  }

  return (
    <PageContainer>
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Link to="/farms" className="hover:text-primary">Fincas</Link>
        <span>/</span>
        <span className="text-foreground">Nueva finca</span>
      </div>

      <PageHeader icon={MapPin} title="Crear finca" />

      <Card className="p-6">
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <Field label="Nombre *" error={errors.name?.message}>
            <Input {...register('name')} placeholder="La Esperanza" />
          </Field>

          <Field label="Tipo de explotación *">
            <Select {...register('farmType')}>
              {FARM_TYPES.map((ft) => (
                <option key={ft.value} value={ft.value}>{ft.label}</option>
              ))}
            </Select>
          </Field>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Municipio">
              <Input {...register('municipality')} placeholder="Manizales" />
            </Field>
            <Field label="Departamento">
              <Input {...register('department')} placeholder="Caldas" />
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Hectáreas" error={errors.hectares?.message}>
              <Input
                type="number"
                step="0.01"
                min="0"
                {...register('hectares')}
                placeholder="120"
              />
            </Field>
            <Field label="Ubicación / Vereda">
              <Input {...register('location')} placeholder="Vereda El Roble" />
            </Field>
          </div>

          {createFarm.isError && (
            <p className="rounded-lg border border-destructive/20 bg-destructive/10 px-4 py-3 text-sm text-destructive">
              No se pudo crear la finca. Intenta de nuevo.
            </p>
          )}

          <div className="flex justify-end gap-3">
            <Button asChild variant="outline">
              <Link to="/farms">Cancelar</Link>
            </Button>
            <Button type="submit" disabled={createFarm.isPending}>
              {createFarm.isPending ? 'Creando...' : 'Crear finca'}
            </Button>
          </div>
        </form>
      </Card>
    </PageContainer>
  );
}
