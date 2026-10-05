import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Building2, MapPin, CheckCircle2, ArrowRight, Beef } from 'lucide-react';
import { getCountryProfile } from '@agrotech/shared';
import { useAuthStore } from '@/store/auth.store';
import { useCreateOrganization } from '@/hooks/useOrganizations';
import { useCreateFarm } from '@/hooks/useFarms';
import { cn } from '@/lib/utils';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input, Select, Field } from '@/components/ui/input';

const orgSchema = z.object({
  name: z.string().min(2, 'Mínimo 2 caracteres').max(120),
  taxId: z.string().max(40).optional().or(z.literal('')),
  country: z.string().min(2).max(2).default('CO'),
});
type OrgForm = z.infer<typeof orgSchema>;

const farmSchema = z.object({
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
type FarmForm = z.infer<typeof farmSchema>;

const FARM_TYPES = [
  { value: 'DUAL_PURPOSE', label: 'Doble propósito', desc: 'Leche y carne' },
  { value: 'BEEF', label: 'Ceba', desc: 'Engorde y carne' },
  { value: 'DAIRY', label: 'Lechería', desc: 'Producción de leche' },
] as const;

export function OnboardingPage() {
  const navigate = useNavigate();
  const { setOrganization, setCountry } = useAuthStore();
  const [step, setStep] = useState<1 | 2>(1);
  const [createdOrgId, setCreatedOrgId] = useState<string | null>(null);

  const createOrg = useCreateOrganization();
  const createFarm = useCreateFarm(createdOrgId);

  const orgForm = useForm<OrgForm>({
    resolver: zodResolver(orgSchema),
    defaultValues: { country: 'CO' },
  });

  const countryProfile = getCountryProfile(orgForm.watch('country'));

  const farmForm = useForm<FarmForm>({
    resolver: zodResolver(farmSchema),
    defaultValues: { farmType: 'DUAL_PURPOSE' },
  });

  async function onSubmitOrg(values: OrgForm) {
    const org = await createOrg.mutateAsync({
      name: values.name,
      taxId: values.taxId || undefined,
      country: values.country || 'CO',
    });
    setCreatedOrgId(org.id);
    setOrganization(org.id);
    setCountry(values.country || 'CO');
    setStep(2);
  }

  async function onSubmitFarm(values: FarmForm) {
    if (!createdOrgId) return;
    await createFarm.mutateAsync({
      name: values.name,
      location: values.location || undefined,
      municipality: values.municipality || undefined,
      department: values.department || undefined,
      hectares: typeof values.hectares === 'number' ? values.hectares : undefined,
      farmType: values.farmType,
    });
    navigate('/dashboard');
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-b from-primary/10 via-background to-background px-4 py-10">
      <div className="w-full max-w-2xl">
        {/* Brand */}
        <div className="mb-6 flex items-center justify-center gap-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary">
            <Beef className="h-5 w-5 text-primary-foreground" />
          </div>
          <span className="font-bold text-foreground">AgriTech ERP</span>
        </div>

        {/* Stepper */}
        <div className="mb-8 flex items-center justify-center gap-3">
          <Step n={1} label="Tu organización" active={step >= 1} done={step > 1} />
          <div className={cn('h-px w-12', step > 1 ? 'bg-primary' : 'bg-border')} />
          <Step n={2} label="Tu primera finca" active={step >= 2} done={false} />
        </div>

        <Card className="p-7">
          {step === 1 && (
            <form onSubmit={orgForm.handleSubmit(onSubmitOrg)} className="space-y-5">
              <div className="mb-1 flex items-center gap-3">
                <Building2 className="h-5 w-5 text-primary" />
                <h1 className="text-2xl font-bold tracking-tight text-foreground">Crea tu organización</h1>
              </div>
              <p className="text-sm text-muted-foreground">
                Una organización agrupa tus fincas, usuarios y registros. Puede ser una empresa
                ganadera, una familia o tu nombre como productor.
              </p>

              <Field label="Nombre *" error={orgForm.formState.errors.name?.message}>
                <Input {...orgForm.register('name')} placeholder="Hacienda San Antonio" />
              </Field>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field label={`${countryProfile.taxIdLabel} / Identificación tributaria`}>
                  <Input {...orgForm.register('taxId')} placeholder={countryProfile.taxIdExample} />
                </Field>
                <Field label="País">
                  <Select {...orgForm.register('country')}>
                    <option value="CO">Colombia</option>
                    <option value="EC">Ecuador</option>
                    <option value="PE">Perú</option>
                    <option value="MX">México</option>
                  </Select>
                </Field>
              </div>

              {createOrg.isError && (
                <p className="rounded-lg border border-destructive/20 bg-destructive/10 px-4 py-2 text-sm text-destructive">
                  No pudimos crear la organización. Intenta de nuevo.
                </p>
              )}

              <Button type="submit" disabled={createOrg.isPending} className="w-full">
                {createOrg.isPending ? 'Creando...' : 'Continuar'}
                <ArrowRight className="h-4 w-4" />
              </Button>
            </form>
          )}

          {step === 2 && (
            <form onSubmit={farmForm.handleSubmit(onSubmitFarm)} className="space-y-5">
              <div className="mb-1 flex items-center gap-3">
                <MapPin className="h-5 w-5 text-primary" />
                <h1 className="text-2xl font-bold tracking-tight text-foreground">Registra tu primera finca</h1>
              </div>
              <p className="text-sm text-muted-foreground">
                Ya luego podrás agregar más. Solo necesitamos lo básico para arrancar.
              </p>

              <Field label="Nombre de la finca *" error={farmForm.formState.errors.name?.message}>
                <Input {...farmForm.register('name')} placeholder="La Esperanza" />
              </Field>

              <div>
                <label className="mb-2 block text-sm font-medium text-foreground">
                  Tipo de explotación *
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {FARM_TYPES.map((ft) => {
                    const selected = farmForm.watch('farmType') === ft.value;
                    return (
                      <label
                        key={ft.value}
                        className={cn(
                          'cursor-pointer rounded-lg border px-3 py-3 text-center transition-colors',
                          selected
                            ? 'border-primary bg-primary/10 ring-2 ring-primary/20'
                            : 'border-border hover:border-input',
                        )}
                      >
                        <input
                          type="radio"
                          value={ft.value}
                          {...farmForm.register('farmType')}
                          className="sr-only"
                        />
                        <p className="text-sm font-semibold text-foreground">{ft.label}</p>
                        <p className="mt-0.5 text-sm text-muted-foreground">{ft.desc}</p>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field label="Municipio">
                  <Input {...farmForm.register('municipality')} placeholder="Manizales" />
                </Field>
                <Field label="Departamento">
                  <Input {...farmForm.register('department')} placeholder="Caldas" />
                </Field>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field label="Hectáreas">
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    {...farmForm.register('hectares')}
                    placeholder="120"
                  />
                </Field>
                <Field label="Ubicación / Vereda">
                  <Input {...farmForm.register('location')} placeholder="Vereda El Roble" />
                </Field>
              </div>

              {createFarm.isError && (
                <p className="rounded-lg border border-destructive/20 bg-destructive/10 px-4 py-2 text-sm text-destructive">
                  No pudimos crear la finca. Intenta de nuevo.
                </p>
              )}

              <div className="flex justify-between gap-3 pt-2">
                <Button type="button" variant="outline" onClick={() => setStep(1)}>
                  Atrás
                </Button>
                <Button type="submit" disabled={createFarm.isPending} className="flex-1">
                  {createFarm.isPending ? 'Creando finca...' : 'Crear finca y entrar'}
                  <CheckCircle2 className="h-4 w-4" />
                </Button>
              </div>
            </form>
          )}
        </Card>

        <p className="mt-6 text-center text-sm text-muted-foreground">
          Todos los datos se guardan asociados a tu organización. Tú decides quién más puede acceder.
        </p>
      </div>
    </div>
  );
}

function Step({
  n,
  label,
  active,
  done,
}: {
  n: number;
  label: string;
  active: boolean;
  done: boolean;
}) {
  return (
    <div className="flex items-center gap-2">
      <div
        className={cn(
          'flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold',
          done
            ? 'bg-primary text-primary-foreground'
            : active
            ? 'border-2 border-primary bg-primary/10 text-primary'
            : 'bg-muted text-muted-foreground',
        )}
      >
        {done ? <CheckCircle2 className="h-4 w-4" /> : n}
      </div>
      <span className={cn('text-sm font-medium', active ? 'text-foreground' : 'text-muted-foreground')}>
        {label}
      </span>
    </div>
  );
}
