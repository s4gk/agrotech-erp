import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useFarmScope } from '@/hooks/useFarmScope';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Plus, Users, Calendar, Trash2 } from 'lucide-react';
import {
  useWorkers,
  useCreateWorker,
  useDeleteWorker,
  useCreateWorkLog,
  usePayroll,
} from '@/hooks/useWorkforce';
import { PageContainer, PageHeader } from '@/components/ui/page';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Button } from '@/components/ui/button';
import { Input, Select, Field } from '@/components/ui/input';
import { todayLocalISO } from '@/lib/dates';

const workerSchema = z.object({
  fullName: z.string().min(2).max(120),
  documentNumber: z.string().max(40).optional().or(z.literal('')),
  role: z.string().max(80).optional().or(z.literal('')),
  phone: z.string().max(20).optional().or(z.literal('')),
  baseSalary: z
    .union([z.string(), z.number()])
    .transform((v) => (v === '' || v == null ? undefined : Number(v)))
    .optional(),
  hireDate: z.string().optional().or(z.literal('')),
});

const logSchema = z.object({
  workerId: z.string().uuid(),
  workDate: z.string().min(8),
  hours: z
    .union([z.string(), z.number()])
    .transform((v) => Number(v))
    .refine((v) => v > 0, 'Debe ser > 0'),
  kind: z.enum(['REGULAR', 'OVERTIME', 'HOLIDAY']),
  notes: z.string().optional().or(z.literal('')),
});

export function WorkersPage() {
  const [showCreate, setShowCreate] = useState(false);
  const [logTarget, setLogTarget] = useState<{ id: string; name: string } | null>(null);
  const today = new Date();
  const [year, setYear] = useState(today.getFullYear());
  const [month, setMonth] = useState(today.getMonth() + 1);

  const [scopeFarmId] = useFarmScope();
  const { data: workers = [], isLoading } = useWorkers(scopeFarmId || undefined);
  const { data: payroll = [] } = usePayroll(year, month);
  const createWorker = useCreateWorker();
  const deleteWorker = useDeleteWorker();
  const createLog = useCreateWorkLog();

  const workerForm = useForm<z.infer<typeof workerSchema>>({
    resolver: zodResolver(workerSchema),
  });
  const logForm = useForm<z.infer<typeof logSchema>>({
    resolver: zodResolver(logSchema),
    defaultValues: {
      workDate: todayLocalISO(),
      kind: 'REGULAR',
      hours: 8,
    },
  });

  async function handleCreateWorker(values: z.infer<typeof workerSchema>) {
    await createWorker.mutateAsync({
      fullName: values.fullName,
      documentNumber: values.documentNumber || undefined,
      role: values.role || undefined,
      phone: values.phone || undefined,
      baseSalary: typeof values.baseSalary === 'number' ? values.baseSalary : undefined,
      hireDate: values.hireDate || undefined,
    });
    workerForm.reset();
    setShowCreate(false);
  }

  async function handleCreateLog(values: z.infer<typeof logSchema>) {
    await createLog.mutateAsync({
      workerId: values.workerId,
      workDate: values.workDate,
      hours: values.hours,
      kind: values.kind,
      notes: values.notes || undefined,
    });
    logForm.reset({
      workDate: todayLocalISO(),
      kind: 'REGULAR',
      hours: 8,
    });
    setLogTarget(null);
  }

  const payrollByWorker = new Map(payroll.map((p) => [p.workerId, p]));

  return (
    <PageContainer>
      <PageHeader
        icon={Users}
        title="Personal"
        description="Trabajadores, jornales y resumen mensual de horas."
        actions={
          <Button onClick={() => setShowCreate((v) => !v)}>
            <Plus className="h-4 w-4" />
            Nuevo trabajador
          </Button>
        }
      />

      {/* Selector de mes */}
      <Card className="flex flex-wrap items-center gap-3 p-4">
        <Calendar className="h-4 w-4 text-muted-foreground" />
        <span className="text-sm font-medium text-foreground">Resumen del mes:</span>
        <Select
          value={month}
          onChange={(e) => setMonth(+e.target.value)}
          className="w-auto"
        >
          {[
            'Enero',
            'Febrero',
            'Marzo',
            'Abril',
            'Mayo',
            'Junio',
            'Julio',
            'Agosto',
            'Septiembre',
            'Octubre',
            'Noviembre',
            'Diciembre',
          ].map((m, i) => (
            <option key={i} value={i + 1}>{m}</option>
          ))}
        </Select>
        <Select
          value={year}
          onChange={(e) => setYear(+e.target.value)}
          className="w-auto"
        >
          {[year - 1, year, year + 1].map((y) => (
            <option key={y} value={y}>{y}</option>
          ))}
        </Select>
      </Card>

      {showCreate && (
        <Card>
          <form onSubmit={workerForm.handleSubmit(handleCreateWorker)} className="space-y-3 p-5">
            <h2 className="font-semibold text-foreground">Nuevo trabajador</h2>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Nombre completo *" error={workerForm.formState.errors.fullName?.message}>
                <Input {...workerForm.register('fullName')} placeholder="Juan Pérez" />
              </Field>
              <Field label="Documento">
                <Input {...workerForm.register('documentNumber')} />
              </Field>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Field label="Cargo">
                <Input {...workerForm.register('role')} placeholder="Mayordomo" />
              </Field>
              <Field label="Teléfono">
                <Input {...workerForm.register('phone')} />
              </Field>
              <Field label="Salario base">
                <Input type="number" step="0.01" {...workerForm.register('baseSalary')} />
              </Field>
            </div>
            <Field label="Fecha vinculación">
              <Input
                type="date"
                {...workerForm.register('hireDate')}
                className="max-w-[200px]"
              />
            </Field>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setShowCreate(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={createWorker.isPending}>
                {createWorker.isPending ? 'Guardando…' : 'Crear trabajador'}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {isLoading ? (
        <Card className="p-6 text-center text-sm text-muted-foreground">Cargando…</Card>
      ) : workers.length === 0 ? (
        <EmptyState icon={Users} title="No hay trabajadores registrados todavía." />
      ) : (
        <Card className="overflow-hidden">
          <div className="grid grid-cols-[2fr_1fr_1fr_1fr_1fr_1fr_auto] gap-3 border-b border-border bg-muted/50 px-4 py-2.5 text-xs font-semibold uppercase text-muted-foreground">
            <span>Trabajador</span>
            <span>Cargo</span>
            <span>Horas reg.</span>
            <span>Horas extra</span>
            <span>Total horas</span>
            <span>Días trab.</span>
            <span>Acción</span>
          </div>
          {workers.map((w) => {
            const p = payrollByWorker.get(w.id);
            return (
              <div
                key={w.id}
                className="grid grid-cols-[2fr_1fr_1fr_1fr_1fr_1fr_auto] items-center gap-3 border-b border-border/60 px-4 py-3 text-sm last:border-0 hover:bg-muted/50"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium text-foreground">{w.fullName}</p>
                  {w.documentNumber && (
                    <p className="truncate text-xs text-muted-foreground">CC {w.documentNumber}</p>
                  )}
                </div>
                <span className="text-xs text-muted-foreground">{w.role ?? '—'}</span>
                <span className="text-sm font-medium text-foreground">{p?.hoursRegular ?? 0}</span>
                <span className="text-sm text-muted-foreground">{p?.hoursOvertime ?? 0}</span>
                <span className="text-sm font-bold text-primary">{p?.totalHours ?? 0}</span>
                <span className="text-xs text-muted-foreground">{p?.daysWorked ?? 0}</span>
                <div className="flex gap-1.5">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setLogTarget({ id: w.id, name: w.fullName })}
                  >
                    + Jornal
                  </Button>
                  <button
                    onClick={() => deleteWorker.mutate(w.id)}
                    className="p-1.5 text-muted-foreground/50 hover:text-destructive"
                    title="Dar de baja"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </Card>
      )}

      {/* Modal jornal */}
      {logTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <Card className="w-full max-w-md shadow-xl">
            <form onSubmit={logForm.handleSubmit(handleCreateLog)} className="space-y-3 p-5">
              <input type="hidden" {...logForm.register('workerId')} value={logTarget.id} />
              <h2 className="font-semibold text-foreground">
                Registrar jornal — <span className="text-primary">{logTarget.name}</span>
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <Field label="Fecha *">
                  <Input type="date" {...logForm.register('workDate')} />
                </Field>
                <Field label="Horas *">
                  <Input type="number" step="0.5" min="0" {...logForm.register('hours')} />
                </Field>
                <Field label="Tipo *">
                  <Select {...logForm.register('kind')}>
                    <option value="REGULAR">Ordinario</option>
                    <option value="OVERTIME">Extra</option>
                    <option value="HOLIDAY">Festivo</option>
                  </Select>
                </Field>
              </div>
              <Field label="Notas">
                <Input {...logForm.register('notes')} />
              </Field>
              <div className="flex justify-end gap-2 pt-1">
                <Button type="button" variant="outline" onClick={() => setLogTarget(null)}>
                  Cancelar
                </Button>
                <Button type="submit" disabled={createLog.isPending}>
                  {createLog.isPending ? 'Guardando…' : 'Registrar jornal'}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </PageContainer>
  );
}
