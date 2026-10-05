import { queryOptions, useMutation, useQueries, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
import { isQueued, offlineCapablePatch } from '@/lib/offline-queue';

export type TaskStatus = 'PENDING' | 'IN_PROGRESS' | 'DONE' | 'CANCELLED';
export type TaskPriority = 'LOW' | 'MEDIUM' | 'HIGH';
export type WorkLogKind = 'REGULAR' | 'OVERTIME' | 'HOLIDAY';

export interface Worker {
  id: string;
  farmId: string | null;
  fullName: string;
  documentNumber: string | null;
  role: string | null;
  phone: string | null;
  baseSalary: number | string | null;
  hireDate: string | null;
  isActive: boolean;
}

export interface Task {
  id: string;
  farmId: string;
  title: string;
  description: string | null;
  workerId: string | null;
  worker: { id: string; fullName: string } | null;
  dueDate: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  completedAt: string | null;
  createdAt: string;
}

export interface WorkLog {
  id: string;
  workerId: string;
  worker: { id: string; fullName: string };
  workDate: string;
  hours: number | string;
  kind: WorkLogKind;
  notes: string | null;
}

export interface PayrollRow {
  workerId: string;
  fullName: string;
  role: string | null;
  baseSalary: number;
  hoursRegular: number;
  hoursOvertime: number;
  hoursHoliday: number;
  totalHours: number;
  daysWorked: number;
}

export interface CreateWorkerInput {
  fullName: string;
  farmId?: string;
  documentNumber?: string;
  role?: string;
  phone?: string;
  baseSalary?: number;
  hireDate?: string;
}

export interface CreateTaskInput {
  title: string;
  description?: string;
  workerId?: string;
  dueDate?: string;
  priority?: TaskPriority;
}

export interface CreateWorkLogInput {
  workerId: string;
  workDate: string;
  hours: number;
  kind?: WorkLogKind;
  notes?: string;
}

// workers
export function useWorkers(farmId?: string) {
  return useQuery({
    queryKey: ['workers', farmId ?? 'all'],
    queryFn: () =>
      apiClient
        .get<{ data: { data: Worker[]; meta: unknown } }>('/workers', { params: { farmId } })
        .then((r) => r.data.data.data),
    staleTime: 30_000,
  });
}

export function useCreateWorker() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (dto: CreateWorkerInput) => apiClient.post('/workers', dto),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['workers'] }),
  });
}

export function useUpdateWorker() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...dto }: { id: string } & Partial<CreateWorkerInput>) =>
      apiClient.patch(`/workers/${id}`, dto),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['workers'] }),
  });
}

export function useDeleteWorker() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiClient.delete(`/workers/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['workers'] }),
  });
}

// work logs
export function useCreateWorkLog() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (dto: CreateWorkLogInput) => apiClient.post('/work-logs', dto),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['work-logs'] });
      qc.invalidateQueries({ queryKey: ['payroll'] });
    },
  });
}

export function usePayroll(year: number, month: number) {
  return useQuery({
    queryKey: ['payroll', year, month],
    queryFn: () =>
      apiClient
        .get<{ data: PayrollRow[] }>(`/work-logs/payroll/${year}/${month}`)
        .then((r) => r.data.data),
    staleTime: 30_000,
  });
}

// tasks
export function useTasks(farmId: string | null | undefined) {
  return useQuery(tasksQuery(farmId));
}

export function tasksQuery(farmId: string | null | undefined) {
  return queryOptions({
    queryKey: ['tasks', farmId],
    queryFn: () =>
      apiClient
        .get<{ data: Record<TaskStatus, Task[]> }>(`/farms/${farmId}/tasks`)
        .then((r) => r.data.data),
    enabled: !!farmId,
    staleTime: 15_000,
  });
}

/**
 * Tareas de varias fincas a la vez, para el panel cuando no hay una finca
 * activa. Comparte `queryKey` con `useTasks`, así que la caché es la misma y no
 * se piden dos veces los mismos datos.
 */
export function useTasksByFarms(farmIds: string[]) {
  return useQueries({
    queries: farmIds.map((farmId) => ({
      queryKey: ['tasks', farmId],
      queryFn: () =>
        apiClient
          .get<{ data: Record<TaskStatus, Task[]> }>(`/farms/${farmId}/tasks`)
          .then((r) => r.data.data),
      staleTime: 15_000,
    })),
    combine: (results) => ({
      data: results.flatMap((r) => (r.data ? Object.values(r.data).flat() : [])),
      isLoading: results.some((r) => r.isLoading),
    }),
  });
}

export function useCreateTask(farmId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (dto: CreateTaskInput) =>
      apiClient.post(`/farms/${farmId}/tasks`, dto),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['tasks', farmId] }),
  });
}

/**
 * Mover o editar una tarea. Va por la cola: «hecha» se marca donde se hizo el
 * trabajo, en el potrero. Sin señal la tarea se mueve de columna en la caché
 * al instante (si no, el trabajador la ve igual y la vuelve a marcar).
 */
export function useUpdateTask() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      ...dto
    }: {
      id: string;
      title?: string;
      description?: string;
      workerId?: string;
      dueDate?: string;
      priority?: TaskPriority;
      status?: TaskStatus;
    }) => {
      const res = await offlineCapablePatch(`/tasks/${id}`, dto, {
        label: dto.status === 'DONE' ? 'Tarea hecha' : 'Cambio en tarea',
        invalidate: ['tasks'],
        coalesceKey: `task:${id}`,
      });
      if (isQueued(res)) moverTareaEnCache(qc, id, dto);
      return res;
    },
    onSuccess: (res) => {
      if (!isQueued(res)) qc.invalidateQueries({ queryKey: ['tasks'] });
    },
  });
}

function moverTareaEnCache(qc: QueryClient, id: string, cambios: Partial<Task>) {
  qc.setQueriesData<Record<TaskStatus, Task[]>>({ queryKey: ['tasks'] }, (prev) => {
    if (!prev || typeof prev !== 'object') return prev;
    let tarea: Task | undefined;
    const sin = Object.fromEntries(
      Object.entries(prev).map(([col, lista]) => {
        if (!Array.isArray(lista)) return [col, lista];
        const t = lista.find((x) => x.id === id);
        if (t) tarea = t;
        return [col, lista.filter((x) => x.id !== id)];
      }),
    ) as Record<TaskStatus, Task[]>;
    if (!tarea) return prev;
    const nueva = { ...tarea, ...cambios } as Task;
    const col = nueva.status;
    return { ...sin, [col]: [...(sin[col] ?? []), nueva] };
  });
}

export function useDeleteTask() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiClient.delete(`/tasks/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['tasks'] }),
  });
}
