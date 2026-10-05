import { useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Beef } from 'lucide-react';
import { useAnimal, useCreateAnimal, useUpdateAnimal } from '@/hooks/useAnimals';
import { FEMALE_STATUS_LABELS, MALE_STATUS_LABELS } from '@/types/animal.types';
import { PageContainer, PageHeader } from '@/components/ui/page';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input, Select, Textarea, Field } from '@/components/ui/input';
import { LoadingScreen } from '@/components/ui/loading';
import { toast } from '@/components/ui/toast';

const OFFLINE_MSG = 'Guardado sin señal. Se manda solo al reconectar.';

const schema = z.object({
  officialTag: z.string().max(50).optional().or(z.literal('')),
  privateTag: z.string().max(50).optional().or(z.literal('')),
  name: z.string().max(100).optional().or(z.literal('')),
  breed: z.string().max(100).optional().or(z.literal('')),
  sex: z.enum(['MALE', 'FEMALE']),
  birthDate: z.string().optional().or(z.literal('')),
  color: z.string().max(50).optional().or(z.literal('')),
  marks: z.string().max(255).optional().or(z.literal('')),
  brandMark: z.string().max(100).optional().or(z.literal('')),
  femaleStatus: z.string().optional().or(z.literal('')),
  maleStatus: z.string().optional().or(z.literal('')),
});

type FormValues = z.infer<typeof schema>;

export function AnimalFormPage() {
  const { farmId, animalId } = useParams<{ farmId: string; animalId?: string }>();
  const navigate = useNavigate();
  const isEdit = !!animalId;

  const { data: existing, isLoading: loadingAnimal } = useAnimal(farmId!, animalId!, );
  const createMutation = useCreateAnimal(farmId!);
  const updateMutation = useUpdateAnimal(farmId!, animalId!);

  const {
    register,
    handleSubmit,
    watch,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { sex: 'FEMALE' },
  });

  const sex = watch('sex');

  useEffect(() => {
    if (existing && isEdit) {
      reset({
        officialTag: existing.officialTag ?? '',
        privateTag: existing.privateTag ?? '',
        name: existing.name ?? '',
        breed: existing.breed ?? '',
        sex: existing.sex,
        birthDate: existing.birthDate ? existing.birthDate.split('T')[0] : '',
        color: existing.color ?? '',
        marks: existing.marks ?? '',
        brandMark: existing.brandMark ?? '',
        femaleStatus: existing.femaleStatus ?? '',
        maleStatus: existing.maleStatus ?? '',
      });
    }
  }, [existing, isEdit, reset]);

  async function onSubmit(values: FormValues) {
    const payload = Object.fromEntries(
      Object.entries(values).filter(([, v]) => v !== '' && v !== undefined),
    );
    if (isEdit) {
      const res = await updateMutation.mutateAsync(payload);
      if ('queued' in res) toast.ok(OFFLINE_MSG);
      navigate(`/farms/${farmId}/animals/${animalId}`);
    } else {
      const created = await createMutation.mutateAsync(payload as never);
      if (created.queued) {
        // Sin señal la ficha del servidor todavía no existe: se vuelve a la
        // lista, donde el animal ya aparece (caché del hato) y se puede pesar.
        toast.ok(OFFLINE_MSG);
        navigate(`/farms/${farmId}/animals`);
      } else {
        navigate(`/farms/${farmId}/animals/${created.animal.id}`);
      }
    }
  }

  if (isEdit && loadingAnimal) {
    return (
      <LoadingScreen label="Cargando la ficha…" />
    );
  }

  const error = createMutation.error ?? updateMutation.error;

  return (
    <PageContainer>
      {/* Breadcrumb */}
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Link to={`/farms/${farmId}/animals`} className="hover:text-primary">
          Animales
        </Link>
        <span>/</span>
        <span className="text-foreground">{isEdit ? 'Editar animal' : 'Registrar animal'}</span>
      </div>

      <PageHeader icon={Beef} title={isEdit ? 'Editar animal' : 'Registrar animal'} />

      <form onSubmit={handleSubmit(onSubmit)} className="w-full space-y-5">
        {/* Identificación */}
        <Card className="space-y-4 p-5">
          <h2 className="text-base font-semibold text-foreground">Identificación</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Chapeta oficial (ICA/SINIGÁN)" error={errors.officialTag?.message}>
              <Input {...register('officialTag')} placeholder="CO-123456789" />
            </Field>
            <Field label="Chapeta particular" error={errors.privateTag?.message}>
              <Input {...register('privateTag')} placeholder="A-001" />
            </Field>
          </div>
          <Field label="Nombre / Alias" error={errors.name?.message}>
            <Input {...register('name')} placeholder="Ej: Lucera" />
          </Field>
        </Card>

        {/* Datos básicos */}
        <Card className="space-y-4 p-5">
          <h2 className="text-base font-semibold text-foreground">Datos básicos</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Sexo *" error={errors.sex?.message}>
              <Select {...register('sex')}>
                <option value="FEMALE">Hembra</option>
                <option value="MALE">Macho</option>
              </Select>
            </Field>
            <Field label="Fecha de nacimiento" error={errors.birthDate?.message}>
              <Input type="date" {...register('birthDate')} />
            </Field>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Raza" error={errors.breed?.message}>
              <Input {...register('breed')} placeholder="Ej: Brahman" />
            </Field>
            <Field label="Color" error={errors.color?.message}>
              <Input {...register('color')} placeholder="Ej: Gris moteado" />
            </Field>
          </div>
          <Field label="Hierro / Marca" error={errors.brandMark?.message}>
            <Input {...register('brandMark')} placeholder="Ej: Hierro LA" />
          </Field>
          <Field label="Marcas especiales / Señas" error={errors.marks?.message}>
            <Textarea {...register('marks')} placeholder="Ej: Lunar en oreja derecha" rows={2} />
          </Field>
        </Card>

        {/* Estado productivo */}
        <Card className="space-y-4 p-5">
          <h2 className="text-base font-semibold text-foreground">Estado productivo</h2>
          {sex === 'FEMALE' ? (
            <Field label="Estado de la hembra" error={errors.femaleStatus?.message}>
              <Select {...register('femaleStatus')}>
                <option value="">Seleccionar...</option>
                {Object.entries(FEMALE_STATUS_LABELS).map(([v, l]) => (
                  <option key={v} value={v}>{l}</option>
                ))}
              </Select>
            </Field>
          ) : (
            <Field label="Estado del macho" error={errors.maleStatus?.message}>
              <Select {...register('maleStatus')}>
                <option value="">Seleccionar...</option>
                {Object.entries(MALE_STATUS_LABELS).map(([v, l]) => (
                  <option key={v} value={v}>{l}</option>
                ))}
              </Select>
            </Field>
          )}
        </Card>

        {error && (
          <p className="rounded-lg border border-destructive/20 bg-destructive/10 px-4 py-3 text-sm text-destructive">
            {(error as { response?: { data?: { message?: string } } })?.response?.data?.message ?? 'Error al guardar'}
          </p>
        )}

        <div className="flex justify-end gap-3">
          <Button asChild variant="outline">
            <Link to={isEdit ? `/farms/${farmId}/animals/${animalId}` : `/farms/${farmId}/animals`}>
              Cancelar
            </Link>
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Guardando...' : isEdit ? 'Guardar cambios' : 'Registrar animal'}
          </Button>
        </div>
      </form>
    </PageContainer>
  );
}
