import { useState } from 'react';
import { cn } from '@/lib/utils';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Plus, Users, Calendar, Trash2, MessageCircle, Pencil, UserCog } from 'lucide-react';
import { UserRole } from '@agrotech/shared';
import {
  useWorkers,
  useCreateWorker,
  useUpdateWorker,
  useDeleteWorker,
  useCreateWorkLog,
  usePayroll,
} from '@/hooks/useWorkforce';
import { usePeople, useSetPersonPhone, type PersonProfile } from '@/hooks/usePeople';
import { useAuthStore } from '@/store/auth.store';
import { PageContainer, PageHeader } from '@/components/ui/page';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { Button, iconActionClass } from '@/components/ui/button';
import { Input, Select, Field } from '@/components/ui/input';
import { MoneyInput } from '@/components/ui/money-input';
import { LoadingCard } from '@/components/ui/loading';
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
  const [phoneTarget, setPhoneTarget] = useState<{ id: string; name: string; phone: string } | null>(
    null,
  );
  const today = new Date();
  const [year, setYear] = useState(today.getFullYear());
  const [month, setMonth] = useState(today.getMonth() + 1);

  const { data: workers = [], isLoading } = useWorkers();
  const { data: payroll = [] } = usePayroll(year, month);
  const createWorker = useCreateWorker();
  const updateWorker = useUpdateWorker();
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
        description="Trabajadores, jornales, horas del mes y el teléfono con el que cada quien le habla al bot."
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
            <h2 className="text-base font-semibold text-foreground">Nuevo trabajador</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
              <Field label="Teléfono WhatsApp">
                <Input
                  {...workerForm.register('phone')}
                  inputMode="tel"
                  placeholder="+57 300 123 4567"
                />
              </Field>
              <Field label="Salario base">
                <MoneyInput {...workerForm.register('baseSalary')} />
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
        <LoadingCard label="Cargando el personal…" />
      ) : workers.length === 0 ? (
        <EmptyState icon={Users} title="No hay trabajadores registrados todavía." />
      ) : (
        <Card className="overflow-hidden">
          <div className="hidden gap-3 border-b border-border bg-muted/50 px-4 py-2.5 text-xs font-semibold uppercase text-muted-foreground md:grid md:grid-cols-[2fr_1fr_1fr_1fr_1fr_1fr_auto]">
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
                className="fila-tabla gap-3 border-b border-border/60 px-4 py-3 text-sm last:border-0 hover:bg-muted/50 md:grid md:grid-cols-[2fr_1fr_1fr_1fr_1fr_1fr_auto] md:items-center"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium text-foreground">{w.fullName}</p>
                  {w.documentNumber && (
                    <p className="truncate text-sm text-muted-foreground">CC {w.documentNumber}</p>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      setPhoneTarget({ id: w.id, name: w.fullName, phone: w.phone ?? '' })
                    }
                    className="mt-0.5 flex items-center gap-1.5 text-sm hover:underline"
                    title="Teléfono de WhatsApp"
                  >
                    <MessageCircle className="h-4 w-4 shrink-0 text-muted-foreground" />
                    {w.phone ? (
                      <span className="truncate text-muted-foreground">{w.phone}</span>
                    ) : (
                      <span className="text-amber-600 dark:text-amber-400">Sin WhatsApp</span>
                    )}
                    <Pencil className="h-3.5 w-3.5 shrink-0 text-muted-foreground/60" />
                  </button>
                </div>
                <span data-col="Cargo" className="text-sm text-muted-foreground">
                  {w.role ?? '—'}
                </span>
                <span data-col="Horas reg." className="text-sm font-medium text-foreground">
                  {p?.hoursRegular ?? 0}
                </span>
                <span data-col="Horas extra" className="text-sm text-muted-foreground">
                  {p?.hoursOvertime ?? 0}
                </span>
                <span data-col="Total horas" className="text-sm font-bold text-primary">
                  {p?.totalHours ?? 0}
                </span>
                <span data-col="Días trab." className="text-sm text-muted-foreground">
                  {p?.daysWorked ?? 0}
                </span>
                <div className="flex justify-end gap-1.5 md:justify-start">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setLogTarget({ id: w.id, name: w.fullName })}
                    aria-label={`Apuntar un jornal de ${w.fullName}`}
                  >
                    + Jornal
                  </Button>
                  <button
                    onClick={() => deleteWorker.mutate(w.id)}
                    className={cn(iconActionClass, 'text-muted-foreground/50 hover:text-destructive')}
                    title="Dar de baja"
                    aria-label={`Dar de baja a ${w.fullName}`}
                  >
                    <Trash2 className="h-5 w-5" />
                  </button>
                </div>
              </div>
            );
          })}
        </Card>
      )}

      {/* Teléfono de WhatsApp del trabajador. Vive aquí porque es un dato de la
          ficha, no de un directorio aparte: quien da de alta al mayordomo es
          quien sabe su número. */}
      {phoneTarget && (
        <PhoneDialog
          target={phoneTarget}
          saving={updateWorker.isPending}
          onCancel={() => setPhoneTarget(null)}
          onSave={async (phone) => {
            await updateWorker.mutateAsync({ id: phoneTarget.id, phone });
            setPhoneTarget(null);
          }}
        />
      )}

      <SystemUsersSection />

      {/* Modal jornal */}
      {logTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <Card className="w-full max-w-md shadow-xl">
            <form onSubmit={logForm.handleSubmit(handleCreateLog)} className="space-y-3 p-5">
              <input type="hidden" {...logForm.register('workerId')} value={logTarget.id} />
              <h2 className="text-base font-semibold text-foreground">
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

/** Un teléfono sirve si tiene al menos 7 dígitos. */
function phoneValid(value: string): boolean {
  return value.replace(/\D/g, '').length >= 7;
}

function PhoneDialog({
  target,
  saving,
  onCancel,
  onSave,
}: {
  target: { name: string; phone: string };
  saving: boolean;
  onCancel: () => void;
  onSave: (phone: string) => void | Promise<void>;
}) {
  const [phone, setPhone] = useState(target.phone);
  const valid = phoneValid(phone);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <Card className="w-full max-w-md shadow-xl">
        <div className="space-y-3 p-5">
          <h2 className="text-base font-semibold text-foreground">
            Teléfono WhatsApp — <span className="text-primary">{target.name}</span>
          </h2>
          <p className="text-sm text-muted-foreground">
            Es el número con el que el asistente de WhatsApp reconoce a esta persona.
          </p>
          <Field label="Número">
            <Input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              inputMode="tel"
              placeholder="+57 300 123 4567"
              autoFocus
            />
          </Field>
          {phone.length > 0 && !valid && (
            <p className="text-sm text-destructive">Número inválido (mínimo 7 dígitos).</p>
          )}
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="outline" onClick={onCancel}>
              Cancelar
            </Button>
            <Button type="button" disabled={!valid || saving} onClick={() => onSave(phone.trim())}>
              {saving ? 'Guardando…' : 'Guardar'}
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}

/**
 * Usuarios del sistema.
 *
 * Antes esto era la pantalla "Personas", un directorio aparte que repetía a los
 * trabajadores que ya estaban aquí. De aquella pantalla solo hacía falta una
 * cosa que no cabe en la ficha del trabajador: el teléfono de quienes tienen
 * cuenta en el ERP. Se queda como una sección al pie de Personal, para
 * OWNER/FOREMAN, que es lo que el API deja ver.
 */
function SystemUsersSection() {
  const role = useAuthStore((s) => s.role);
  const allowed = role === UserRole.OWNER || role === UserRole.FOREMAN;
  const people = usePeople();
  const [target, setTarget] = useState<PersonProfile | null>(null);
  const setPhone = useSetPersonPhone();

  if (!allowed) return null;

  const users = people.data?.users ?? [];
  const sinVincular = users.filter((u) => !u.linked).length;

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <UserCog className="h-5 w-5 text-muted-foreground" />
        <h2 className="text-base font-semibold text-foreground">
          Usuarios del sistema <span className="text-muted-foreground">({users.length})</span>
        </h2>
        {sinVincular > 0 && (
          <Badge variant="warning">{sinVincular} sin teléfono para el bot</Badge>
        )}
      </div>

      {people.isLoading ? (
        <LoadingCard label="Cargando los jornales…" className="p-4" />
      ) : people.isError ? (
        <Card className="p-4 text-sm text-destructive">
          No se pudo cargar la lista de usuarios.
        </Card>
      ) : users.length === 0 ? (
        <Card className="p-4 text-sm text-muted-foreground">No hay usuarios registrados.</Card>
      ) : (
        <Card className="overflow-hidden">
          {users.map((u) => (
            <div
              key={`${u.actorType}:${u.actorId}`}
              className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 px-4 py-3 last:border-0"
            >
              <div className="min-w-0">
                <p className="truncate font-medium text-foreground">{u.name}</p>
                <p className="truncate text-sm text-muted-foreground">
                  {[u.role, u.email].filter(Boolean).join(' · ')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTarget(u)}
                className="flex items-center gap-1.5 text-sm hover:underline"
              >
                <MessageCircle className="h-4 w-4 shrink-0 text-muted-foreground" />
                {u.phone ? (
                  <span className="text-muted-foreground">{u.phone}</span>
                ) : (
                  <span className="text-amber-600 dark:text-amber-400">Sin WhatsApp</span>
                )}
                <Pencil className="h-3.5 w-3.5 shrink-0 text-muted-foreground/60" />
              </button>
            </div>
          ))}
        </Card>
      )}

      {target && (
        <PhoneDialog
          target={{ name: target.name, phone: target.phone ?? '' }}
          saving={setPhone.isPending}
          onCancel={() => setTarget(null)}
          onSave={async (phone) => {
            await setPhone.mutateAsync({
              actorType: target.actorType,
              actorId: target.actorId,
              phone,
            });
            setTarget(null);
          }}
        />
      )}
    </section>
  );
}
