import { useState } from 'react';
import { Wheat, Calculator, Plus, Trash2, CheckCircle2, AlertTriangle } from 'lucide-react';
import {
  useRequirements,
  useFeedIngredients,
  useCreateIngredient,
  useDeleteIngredient,
  useBalanceRation,
  type BalanceResult,
} from '@/hooks/useNutrition';
import { cn, formatCurrency } from '@/lib/utils';
import { PageContainer, PageHeader } from '@/components/ui/page';
import { Card } from '@/components/ui/card';
import { Button, iconActionClass } from '@/components/ui/button';
import { Input, Select, Field } from '@/components/ui/input';
import { MoneyInput } from '@/components/ui/money-input';
import { Glosario, HelpTip } from '@/components/ui/help-tip';

const emptyForm = {
  name: '',
  dryMatterPct: '',
  tdnPct: '',
  crudeProteinPct: '',
  costPerKg: '',
  maxInclusionPct: '',
  calciumPct: '',
  phosphorusPct: '',
};

export function NutritionPage() {
  const { data: presets = [] } = useRequirements();
  const { data: ingredients = [] } = useFeedIngredients();
  const createIng = useCreateIngredient();
  const delIng = useDeleteIngredient();
  const balance = useBalanceRation();

  const [category, setCategory] = useState('');
  const [dmiKg, setDmiKg] = useState<string>('');
  const [minTdnPct, setMinTdn] = useState<string>('');
  const [minCpPct, setMinCp] = useState<string>('');
  const [result, setResult] = useState<BalanceResult | null>(null);

  const [form, setForm] = useState(emptyForm);

  function onCategory(key: string) {
    setCategory(key);
    const p = presets.find((x) => x.key === key);
    if (p) {
      setDmiKg(String(p.dmiKg));
      setMinTdn(String(p.minTdnPct));
      setMinCp(String(p.minCpPct));
    }
  }

  async function formulate() {
    const res = await balance.mutateAsync({
      category: category || undefined,
      dmiKg: dmiKg === '' ? undefined : Number(dmiKg),
      minTdnPct: minTdnPct === '' ? undefined : Number(minTdnPct),
      minCpPct: minCpPct === '' ? undefined : Number(minCpPct),
    });
    setResult(res);
  }

  async function addIngredient(e: React.FormEvent) {
    e.preventDefault();
    await createIng.mutateAsync({
      name: form.name,
      dryMatterPct: Number(form.dryMatterPct),
      tdnPct: Number(form.tdnPct),
      crudeProteinPct: Number(form.crudeProteinPct),
      costPerKg: Number(form.costPerKg),
      maxInclusionPct: form.maxInclusionPct === '' ? undefined : Number(form.maxInclusionPct),
      calciumPct: form.calciumPct === '' ? undefined : Number(form.calciumPct),
      phosphorusPct: form.phosphorusPct === '' ? undefined : Number(form.phosphorusPct),
    });
    setForm(emptyForm);
  }

  const set = (k: keyof typeof emptyForm) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const canFormulate = dmiKg !== '' && minTdnPct !== '' && minCpPct !== '' && ingredients.length > 0;

  return (
    <PageContainer>
      <PageHeader
        icon={Wheat}
        title="Nutrición — Formulador de raciones"
        description="Balanceo de mínimo costo: encuentra la mezcla más barata que cumple los requerimientos de energía (NDT) y proteína (PC)."
      />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Formulador */}
        <div className="space-y-4">
          <Card className="space-y-3 p-5">
            <h2 className="text-base font-semibold flex items-center gap-2 text-foreground">
              <Calculator className="h-4 w-4 text-primary" />
              Requerimiento objetivo
            </h2>
            <Field label="Categoría animal">
              <Select value={category} onChange={(e) => onCategory(e.target.value)}>
                <option value="">Selecciona…</option>
                {presets.map((p) => (
                  <option key={p.key} value={p.key}>{p.label}</option>
                ))}
              </Select>
            </Field>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Field label="Consumo MS (kg/día)">
                <Input type="number" step="0.1" min="0" value={dmiKg} onChange={(e) => setDmiKg(e.target.value)} />
              </Field>
              <Field label={<span className="inline-flex items-center gap-0.5">NDT mín. (%)<HelpTip term="ndt" /></span>}>
                <Input type="number" step="1" min="0" max="100" value={minTdnPct} onChange={(e) => setMinTdn(e.target.value)} />
              </Field>
              <Field label={<span className="inline-flex items-center gap-0.5">PC mín. (%)<HelpTip term="pc" /></span>}>
                <Input type="number" step="0.5" min="0" max="100" value={minCpPct} onChange={(e) => setMinCp(e.target.value)} />
              </Field>
            </div>
            <Button
              onClick={formulate}
              disabled={!canFormulate || balance.isPending}
              className="w-full"
            >
              {balance.isPending ? 'Formulando…' : 'Formular ración óptima'}
            </Button>
            {ingredients.length === 0 && (
              <p className="text-sm text-amber-600 dark:text-amber-400">Agrega al menos un ingrediente para poder formular.</p>
            )}
          </Card>

          {/* Resultado */}
          {result && (
            <Card className="p-5">
              {!result.feasible ? (
                <div className="flex items-start gap-2 text-amber-600 dark:text-amber-400">
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
                  <p className="text-sm">{result.message}</p>
                </div>
              ) : (
                <>
                  <div className="mb-3 flex items-center justify-between">
                    <h3 className="text-base font-semibold text-foreground">Ración óptima</h3>
                    <div className="text-right">
                      <p className="text-sm text-muted-foreground">Costo por animal/día</p>
                      <p className="text-lg font-bold text-primary">{formatCurrency(result.totalCostPerDay)}</p>
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border text-xs uppercase text-muted-foreground">
                        <th className="py-1.5 text-left">Ingrediente</th>
                        <th className="text-right">kg/día</th>
                        <th className="text-right">% MS</th>
                        <th className="text-right">Costo/día</th>
                      </tr>
                    </thead>
                    <tbody>
                      {result.items.map((it) => (
                        <tr key={it.ingredientId} className="border-b border-border/60">
                          <td className="py-1.5 text-foreground">{it.name}</td>
                          <td className="text-right">{it.kgAsFed}</td>
                          <td className="text-right">{it.pctOfDm}%</td>
                          <td className="text-right">{formatCurrency(it.costPerDay)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  </div>
                  <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-lg bg-muted/50 p-2">
                      <p className="text-sm text-muted-foreground">MS total</p>
                      <p className="text-sm font-bold text-foreground">{result.analysis.dmKg} kg</p>
                    </div>
                    <div className={cn('rounded-lg p-2', result.analysis.meetsTdn ? 'bg-emerald-500/10' : 'bg-destructive/10')}>
                      <p className="text-sm text-muted-foreground">NDT logrado</p>
                      <p className="text-sm font-bold text-foreground">
                        {result.analysis.tdnPct}% <span className="text-sm text-muted-foreground">/ {result.analysis.required.minTdnPct}%</span>
                      </p>
                    </div>
                    <div className={cn('rounded-lg p-2', result.analysis.meetsCp ? 'bg-emerald-500/10' : 'bg-destructive/10')}>
                      <p className="text-sm text-muted-foreground">PC logrado</p>
                      <p className="text-sm font-bold text-foreground">
                        {result.analysis.cpPct}% <span className="text-sm text-muted-foreground">/ {result.analysis.required.minCpPct}%</span>
                      </p>
                    </div>
                  </div>
                  {result.analysis.meetsTdn && result.analysis.meetsCp && (
                    <p className="mt-3 flex items-center gap-1.5 text-sm text-emerald-600 dark:text-emerald-400">
                      <CheckCircle2 className="h-4 w-4" /> La ración cumple los requerimientos de energía y proteína.
                    </p>
                  )}
                </>
              )}
            </Card>
          )}
        </div>

        {/* Ingredientes */}
        <Card className="p-5">
          <h2 className="text-base font-semibold mb-3 flex items-center gap-2 text-foreground">
            <Wheat className="h-4 w-4 text-primary" />
            Ingredientes disponibles
          </h2>

          <div className="mb-4 max-h-[260px] overflow-auto rounded-lg border border-border">
            {ingredients.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">Aún no hay ingredientes</p>
            ) : (
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-muted/50">
                  <tr className="text-xs uppercase text-muted-foreground">
                    <th className="px-3 py-2 text-left">Nombre</th>
                    <th className="text-right">MS%</th>
                    <th className="text-right">NDT%</th>
                    <th className="text-right">PC%</th>
                    <th className="text-right">$/kg</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {ingredients.map((i) => (
                    <tr key={i.id} className="border-b border-border/60">
                      <td className="px-3 py-1.5 text-foreground">{i.name}</td>
                      <td className="text-right">{i.dryMatterPct}</td>
                      <td className="text-right">{i.tdnPct}</td>
                      <td className="text-right">{i.crudeProteinPct}</td>
                      <td className="text-right">{formatCurrency(i.costPerKg)}</td>
                      <td className="pr-2 text-right">
                        <button
                          onClick={() => delIng.mutate(i.id)}
                          title="Quitar ingrediente"
                          aria-label={`Quitar ${i.name} de la ración`}
                          className={cn(iconActionClass, 'text-muted-foreground/50 hover:text-destructive')}
                        >
                          <Trash2 className="h-5 w-5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <form onSubmit={addIngredient} className="space-y-2.5 border-t border-border pt-3">
            <h3 className="text-base font-semibold flex items-center gap-1.5 text-foreground">
              <Plus className="h-3.5 w-3.5" /> Agregar ingrediente
            </h3>
            <Input required placeholder="Nombre (ej. Maíz molido)" value={form.name} onChange={set('name')} />
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <Input required type="number" step="0.1" min="1" max="100" placeholder="MS %" value={form.dryMatterPct} onChange={set('dryMatterPct')} />
              <Input required type="number" step="0.1" min="0" max="100" placeholder="NDT %" value={form.tdnPct} onChange={set('tdnPct')} />
              <Input required type="number" step="0.1" min="0" max="100" placeholder="PC %" value={form.crudeProteinPct} onChange={set('crudeProteinPct')} />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <MoneyInput required placeholder="$/kg" value={form.costPerKg} onChange={set('costPerKg')} />
              <Input type="number" step="1" min="0" max="100" placeholder="Tope MS %" value={form.maxInclusionPct} onChange={set('maxInclusionPct')} />
              <Input type="number" step="0.01" min="0" placeholder="Ca % (opc.)" value={form.calciumPct} onChange={set('calciumPct')} />
            </div>
            {createIng.isError && <p className="text-sm text-destructive">No se pudo guardar el ingrediente.</p>}
            <Button type="submit" disabled={createIng.isPending} className="w-full">
              {createIng.isPending ? 'Guardando…' : 'Agregar'}
            </Button>
          </form>
        </Card>
      </div>

      {/* NDT y PC son las dos siglas que más se preguntan aquí. */}
      <Glosario claves={['ndt', 'pc']} />
    </PageContainer>
  );
}
