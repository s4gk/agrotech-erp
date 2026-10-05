import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useSensor,
  useSensors,
  useDraggable,
  useDroppable,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import {
  Plus,
  Clock,
  CheckCircle2,
  ListTodo,
  AlertCircle,
  Trash2,
  GripVertical,
  MoreVertical,
  Play,
} from 'lucide-react';
import {
  useTasks,
  useCreateTask,
  useUpdateTask,
  useDeleteTask,
  useWorkers,
  type Task,
  type TaskStatus,
} from '@/hooks/useWorkforce';
import { cn } from '@/lib/utils';
import { PageContainer, PageHeader } from '@/components/ui/page';
import { Card } from '@/components/ui/card';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import { Button, iconActionClass } from '@/components/ui/button';
import { Input, Textarea, Select, Field } from '@/components/ui/input';
import { toast } from '@/components/ui/toast';
import { useConfirm } from '@/components/ui/confirm-dialog';
import { Loading } from '@/components/ui/loading';
import { useDeferredDelete } from '@/hooks/useDeferredDelete';
import { useActiveFarm } from '@/components/layout/FarmSwitcher';
import { GlassStats, HeroBar, HeroButton, MobileHero } from '@/components/mobile/hero';
import { FilterChips, MPill, diaMes, type MPillTone } from '@/components/mobile/surfaces';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

const STATUS_INFO: Record<
  TaskStatus,
  { label: string; bg: string; icon: React.ComponentType<{ className?: string }> }
> = {
  PENDING: { label: 'Pendiente', bg: 'bg-muted/50 border-border', icon: ListTodo },
  IN_PROGRESS: { label: 'En progreso', bg: 'bg-amber-500/10 border-amber-500/20', icon: Clock },
  DONE: { label: 'Completada', bg: 'bg-emerald-500/10 border-emerald-500/20', icon: CheckCircle2 },
  CANCELLED: { label: 'Cancelada', bg: 'bg-rose-500/10 border-rose-500/20', icon: AlertCircle },
};

const PRIORITY_INFO: Record<Task['priority'], { label: string; variant: BadgeProps['variant'] }> = {
  HIGH: { label: 'Alta', variant: 'danger' },
  MEDIUM: { label: 'Media', variant: 'warning' },
  LOW: { label: 'Baja', variant: 'neutral' },
};

const schema = z.object({
  title: z.string().min(2, 'Mínimo 2 caracteres').max(200),
  description: z.string().optional().or(z.literal('')),
  workerId: z.string().optional().or(z.literal('')),
  dueDate: z.string().optional().or(z.literal('')),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH']).default('MEDIUM'),
});

const COLUMNS: TaskStatus[] = ['PENDING', 'IN_PROGRESS', 'DONE'];

export function TasksPage() {
  const { farmId } = useParams<{ farmId: string }>();
  const [showForm, setShowForm] = useState(false);
  const [activeTask, setActiveTask] = useState<Task | null>(null);

  const { data: tasks, isLoading } = useTasks(farmId);
  const { data: workers = [] } = useWorkers();
  const createMutation = useCreateTask(farmId!);
  const updateMutation = useUpdateTask();
  const deleteMutation = useDeleteTask();
  const confirm = useConfirm();

  // Igual que en Finanzas: se pregunta, la tarjeta se esconde y el borrado
  // real espera ocho segundos detrás del Deshacer.
  const deferred = useDeferredDelete({ onCommit: (id) => deleteMutation.mutate(id) });

  /**
   * Marcar hecha sin arrastrar. El tablero se maneja bien con el ratón, pero en
   * el celular arrastrar una tarjeta a otra columna con el dedo mojado no sale:
   * la tarea se quedaba pendiente aunque estuviera hecha desde las seis.
   */
  function handleDone(task: Task) {
    const antes = task.status;
    updateMutation.mutate({ id: task.id, status: 'DONE' });
    toast.undo(`"${task.title}" queda hecha.`, () => {
      updateMutation.mutate({ id: task.id, status: antes });
    });
  }

  async function handleDelete(task: Task) {
    const ok = await confirm({
      title: '¿Borrar esta tarea?',
      description: `"${task.title}". Tendrás ocho segundos para deshacerlo.`,
      confirmLabel: 'Borrar',
      destructive: true,
    });
    if (!ok) return;
    deferred.schedule(task.id, `Se borró "${task.title}".`);
  }

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
  );

  const { register, handleSubmit, reset, formState: { errors } } = useForm<
    z.infer<typeof schema>
  >({
    resolver: zodResolver(schema),
    defaultValues: { priority: 'MEDIUM' },
  });

  async function handleCreate(values: z.infer<typeof schema>) {
    await createMutation.mutateAsync({
      title: values.title,
      description: values.description || undefined,
      workerId: values.workerId || undefined,
      dueDate: values.dueDate || undefined,
      priority: values.priority,
    });
    reset({ priority: 'MEDIUM' });
    setShowForm(false);
    toast.ok('Tarea creada.');
  }

  function handleDragStart(event: DragStartEvent) {
    const taskId = event.active.id as string;
    const allTasks = COLUMNS.flatMap((c) => tasks?.[c] ?? []);
    const t = allTasks.find((x) => x.id === taskId);
    setActiveTask(t ?? null);
  }

  function handleDragEnd(event: DragEndEvent) {
    setActiveTask(null);
    const { active, over } = event;
    if (!over) return;
    const taskId = active.id as string;
    const newStatus = over.id as TaskStatus;
    if (!COLUMNS.includes(newStatus)) return;
    const allTasks = COLUMNS.flatMap((c) => tasks?.[c] ?? []);
    const task = allTasks.find((t) => t.id === taskId);
    if (!task || task.status === newStatus) return;
    updateMutation.mutate({ id: taskId, status: newStatus });
  }

  // ── Celular: lista por estado en vez del tablero de tres columnas ──
  const { farm } = useActiveFarm();
  const [vista, setVista] = useState<'pendientes' | 'curso' | 'hechas' | 'todas'>('pendientes');
  const visibles = (st: TaskStatus) => (tasks?.[st] ?? []).filter((t) => !deferred.isHidden(t.id));
  const pendientes = visibles('PENDING');
  const enCurso = visibles('IN_PROGRESS');
  const hechas = visibles('DONE');
  const atrasadas = [...pendientes, ...enCurso].filter(isOverdue).length;
  const movil = {
    onDone: handleDone,
    onDelete: handleDelete,
    onStart: (t: Task) => updateMutation.mutate({ id: t.id, status: 'IN_PROGRESS' }),
  };

  return (
    <>
      <MobileHero>
        <HeroBar
          back="/dashboard"
          backLabel="Volver al Panel"
          eyebrow={farm?.name}
          title="Tareas"
          actions={
            <HeroButton tone="lima" aria-label="Nueva tarea" onClick={() => setShowForm(true)}>
              <Plus className="h-5 w-5" />
            </HeroButton>
          }
        />
        <div className="rounded-[22px] border border-white/[0.16] bg-white/[0.09] p-4">
          <GlassStats
            big
            items={[
              { label: 'Atrasadas', value: atrasadas, tone: atrasadas > 0 ? 'danger' : undefined },
              { label: 'En curso', value: enCurso.length },
              { label: 'Hechas', value: hechas.length, tone: 'ok' },
            ]}
          />
        </div>
      </MobileHero>
      <div className="mb-4 md:hidden">
        <FilterChips
          tabs
          label="Estado"
          value={vista}
          onChange={setVista}
          options={[
            { value: 'pendientes', label: 'Por hacer' },
            { value: 'curso', label: 'En curso' },
            { value: 'hechas', label: 'Hechas' },
            { value: 'todas', label: 'Todas' },
          ]}
        />
      </div>

    <PageContainer>
      <PageHeader
        className="max-md:hidden"
        icon={ListTodo}
        title="Tareas del día"
        description="Toca el visto para darla por hecha, o arrastra la tarjeta a otra columna."
        actions={
          <Button onClick={() => setShowForm((v) => !v)}>
            <Plus className="h-4 w-4" />
            Nueva tarea
          </Button>
        }
      />

      {showForm && (
        <Card>
          <form onSubmit={handleSubmit(handleCreate)} className="space-y-3 p-5">
            <h2 className="text-base font-semibold text-foreground">Crear tarea</h2>
            <Field label="Título *" error={errors.title?.message}>
              <Input {...register('title')} placeholder="Vacunar lote norte" />
            </Field>
            <Field label="Descripción">
              <Textarea {...register('description')} rows={2} />
            </Field>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Field label="Asignar a">
                <Select {...register('workerId')}>
                  <option value="">Sin asignar</option>
                  {workers.map((w) => (
                    <option key={w.id} value={w.id}>{w.fullName}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Fecha límite">
                <Input type="date" {...register('dueDate')} />
              </Field>
              <Field label="Prioridad">
                <Select {...register('priority')}>
                  <option value="HIGH">Alta</option>
                  <option value="MEDIUM">Media</option>
                  <option value="LOW">Baja</option>
                </Select>
              </Field>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setShowForm(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? 'Creando…' : 'Crear tarea'}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {isLoading ? (
        <Loading label="Cargando las tareas…" className="text-left" />
      ) : (
        <DndContext sensors={sensors} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
          <div className="grid grid-cols-1 gap-3 max-md:hidden md:grid-cols-3">
            {COLUMNS.map((status) => (
              <KanbanColumn
                key={status}
                status={status}
                tasks={(tasks?.[status] ?? []).filter((t) => !deferred.isHidden(t.id))}
                onDelete={handleDelete}
                onDone={handleDone}
              />
            ))}
          </div>
          <DragOverlay>
            {activeTask ? <TaskCardView task={activeTask} dragging /> : null}
          </DragOverlay>
        </DndContext>
      )}
    </PageContainer>

      {/* Celular: va después del PageContainer para que el formulario de
          «Nueva tarea» (que vive adentro) quede arriba de la lista. */}
      {!isLoading && (
        <div className="flex flex-col gap-3 md:hidden">
          {vista === 'pendientes' && (
            <>
              <TareasMovil tareas={pendientes} vacio="No hay tareas por hacer." {...movil} />
              {enCurso.length > 0 && (
                <>
                  <p className="mx-1 mt-1.5 text-sm font-semibold text-m-mut">En curso</p>
                  <TareasMovil tareas={enCurso} {...movil} />
                </>
              )}
            </>
          )}
          {vista === 'curso' && <TareasMovil tareas={enCurso} vacio="Nada en curso." {...movil} />}
          {vista === 'hechas' && <TareasMovil tareas={hechas} vacio="Todavía no hay tareas hechas." {...movil} />}
          {vista === 'todas' && (
            <TareasMovil tareas={[...pendientes, ...enCurso, ...hechas]} vacio="No hay tareas." {...movil} />
          )}
        </div>
      )}
    </>
  );
}

function isOverdue(task: Task): boolean {
  return (
    !!task.dueDate && task.status !== 'DONE' && new Date(task.dueDate).getTime() < Date.now() - 86_400_000
  );
}

const PRIORITY_TONE: Record<Task['priority'], MPillTone> = { HIGH: 'danger', MEDIUM: 'warn', LOW: 'neutral' };

/**
 * Tarjeta de tarea del celular (maqueta Tareas.dc.html): el círculo para darla
 * por hecha a la izquierda, al alcance del pulgar, y el resto de acciones en
 * un menú. Arrastrar entre columnas no existe aquí: con el dedo no salía.
 */
function TareasMovil({
  tareas,
  vacio,
  onDone,
  onDelete,
  onStart,
}: {
  tareas: Task[];
  vacio?: string;
  onDone: (t: Task) => void;
  onDelete: (t: Task) => void;
  onStart: (t: Task) => void;
}) {
  if (tareas.length === 0) {
    return vacio ? <p className="rounded-[20px] bg-m-card p-6 text-center text-m-mut">{vacio}</p> : null;
  }
  return (
    <>
      {tareas.map((t) => {
        const vencida = isOverdue(t);
        // slice: la fecha límite es un día, no un instante; con new Date() en
        // Bogotá la medianoche UTC caía en el día anterior.
        const fecha = t.dueDate ? diaMes(t.dueDate.slice(0, 10)) : null;
        return (
          <div key={t.id} className="flex items-center gap-2 rounded-[20px] bg-m-card py-2 pl-1.5 pr-1 text-m-ink shadow-m-card">
            {t.status === 'DONE' ? (
              <span className="flex h-11 w-11 shrink-0 items-center justify-center text-m-hoja-ink">
                <CheckCircle2 className="h-7 w-7" />
              </span>
            ) : t.status === 'IN_PROGRESS' ? (
              <button
                type="button"
                onClick={() => onDone(t)}
                aria-label={`Marcar "${t.title}" como hecha`}
                className="flex h-11 w-11 shrink-0 items-center justify-center"
              >
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-m-hoja text-m-hoja-ink">
                  <Clock className="h-4 w-4" />
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onDone(t)}
                aria-label={`Marcar "${t.title}" como hecha`}
                className="flex h-11 w-11 shrink-0 items-center justify-center"
              >
                <span className="h-7 w-7 rounded-full border-2 border-[#b7c3ad] bg-m-card" />
              </button>
            )}
            <div className="flex min-w-0 flex-1 flex-col gap-1 py-1">
              <span className={cn('font-semibold leading-[22px]', t.status === 'DONE' && 'text-m-mut line-through')}>
                {t.title}
              </span>
              <span className="flex flex-wrap items-center gap-1.5">
                <MPill tone={PRIORITY_TONE[t.priority]}>{PRIORITY_INFO[t.priority].label}</MPill>
                {fecha && (
                  <span className={cn('text-sm', vencida ? 'font-semibold text-[#b42318]' : 'text-m-mut')}>
                    {vencida ? `Venció el ${fecha}` : t.status === 'IN_PROGRESS' ? `Para el ${fecha}` : fecha}
                  </span>
                )}
                {t.worker && <span className="truncate text-sm text-m-mut">· {t.worker.fullName}</span>}
              </span>
            </div>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label={`Más acciones de "${t.title}"`}
                  className={cn(iconActionClass, 'text-m-mut')}
                >
                  <MoreVertical className="h-5 w-5" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {t.status === 'PENDING' && (
                  <DropdownMenuItem onSelect={() => onStart(t)}>
                    <Play className="h-4 w-4" />
                    Empezar
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem onSelect={() => onDelete(t)} className="text-red-600">
                  <Trash2 className="h-4 w-4" />
                  Borrar
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        );
      })}
    </>
  );
}

function KanbanColumn({
  status,
  tasks,
  onDelete,
  onDone,
}: {
  status: TaskStatus;
  tasks: Task[];
  onDelete: (task: Task) => void;
  onDone: (task: Task) => void;
}) {
  const info = STATUS_INFO[status];
  const { setNodeRef, isOver } = useDroppable({ id: status });
  return (
    <div
      ref={setNodeRef}
      className={cn(
        'min-h-[400px] rounded-xl border p-3 transition-colors',
        info.bg,
        isOver && 'ring-2 ring-primary',
      )}
    >
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-base font-semibold inline-flex items-center gap-2 text-foreground">
          <info.icon className="h-4 w-4" />
          {info.label}
        </h3>
        <Badge variant="neutral">{tasks.length}</Badge>
      </div>
      <div className="space-y-2">
        {tasks.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            Suelta tareas aquí
          </p>
        ) : (
          tasks.map((task) => (
            <DraggableTask key={task.id} task={task} onDelete={onDelete} onDone={onDone} />
          ))
        )}
      </div>
    </div>
  );
}

function DraggableTask({
  task,
  onDelete,
  onDone,
}: {
  task: Task;
  onDelete: (task: Task) => void;
  onDone: (task: Task) => void;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: task.id });

  return (
    <div
      ref={setNodeRef}
      style={{ opacity: isDragging ? 0.4 : 1 }}
      className="touch-none"
    >
      <TaskCardView
        task={task}
        onDelete={onDelete}
        onDone={onDone}
        dragHandleProps={{ ...attributes, ...listeners }}
      />
    </div>
  );
}

function TaskCardView({
  task,
  onDelete,
  onDone,
  dragHandleProps,
  dragging,
}: {
  task: Task;
  onDelete?: (task: Task) => void;
  onDone?: (task: Task) => void;
  dragHandleProps?: React.HTMLAttributes<HTMLButtonElement>;
  dragging?: boolean;
}) {
  const overdue =
    task.dueDate &&
    task.status !== 'DONE' &&
    new Date(task.dueDate).getTime() < Date.now() - 86_400_000;

  const priority = PRIORITY_INFO[task.priority];

  return (
    <Card
      className={cn('p-3', dragging && 'rotate-1 scale-[1.02] shadow-lg')}
    >
      <div className="mb-2 flex items-start gap-2">
        {dragHandleProps && (
          <button
            {...dragHandleProps}
            className={cn(iconActionClass, 'cursor-grab text-muted-foreground/40 hover:text-muted-foreground active:cursor-grabbing')}
            title="Arrastrar"
            type="button"
            aria-label={`Mover la tarea ${task.title}`}
          >
            <GripVertical className="h-5 w-5" />
          </button>
        )}
        <p className="flex-1 text-sm font-medium text-foreground">{task.title}</p>
        {onDone && task.status !== 'DONE' && (
          <button
            onClick={() => onDone(task)}
            className={cn(iconActionClass, 'text-muted-foreground/60 hover:bg-emerald-500/10 hover:text-emerald-600')}
            title="Marcar como hecha"
            aria-label={`Marcar "${task.title}" como hecha`}
          >
            <CheckCircle2 className="h-5 w-5" />
          </button>
        )}
        {onDelete && (
          <button
            onClick={() => onDelete(task)}
            className={cn(iconActionClass, 'text-muted-foreground/40 hover:text-destructive')}
            title="Eliminar"
            aria-label={`Eliminar "${task.title}"`}
          >
            <Trash2 className="h-5 w-5" />
          </button>
        )}
      </div>
      {task.description && (
        <p className="mb-2 line-clamp-2 text-sm text-muted-foreground">{task.description}</p>
      )}
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Badge variant={priority.variant}>{priority.label}</Badge>
        {task.worker && (
          <span className="truncate text-muted-foreground">{task.worker.fullName}</span>
        )}
        {task.dueDate && (
          <span className={overdue ? 'font-medium text-destructive' : 'text-muted-foreground'}>
            {new Date(task.dueDate).toLocaleDateString('es-CO', {
              day: 'numeric',
              month: 'short',
            })}
            {overdue && ' ⚠'}
          </span>
        )}
      </div>
    </Card>
  );
}
