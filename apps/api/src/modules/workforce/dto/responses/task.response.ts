import { ApiProperty } from '@nestjs/swagger';
import { TaskPriority, TaskStatus } from '@prisma/client';

/**
 * Subforma embebida: referencia compacta del trabajador asignado a una tarea.
 */
export class TaskWorkerRefDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  fullName!: string;
}

/**
 * Forma de respuesta (contrato Swagger) de una tarea del Kanban. Espeja los
 * campos escalares del modelo Prisma `Task` e incluye la relación opcional
 * `worker` que inyecta `listTasks`. Documenta /api/docs; NO altera el runtime.
 */
export class TaskResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  organizationId!: string;

  @ApiProperty({ format: 'uuid' })
  farmId!: string;

  @ApiProperty({ required: false, nullable: true, format: 'uuid' })
  workerId?: string | null;

  @ApiProperty()
  title!: string;

  @ApiProperty({ required: false, nullable: true })
  description?: string | null;

  @ApiProperty({ required: false, nullable: true, format: 'date-time', description: 'Fecha límite (DATE)' })
  dueDate?: Date | null;

  @ApiProperty({ enum: TaskPriority })
  priority!: TaskPriority;

  @ApiProperty({ enum: TaskStatus })
  status!: TaskStatus;

  @ApiProperty({ required: false, nullable: true, format: 'date-time' })
  completedAt?: Date | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: Date;

  @ApiProperty({ type: () => TaskWorkerRefDto, required: false, nullable: true })
  worker?: TaskWorkerRefDto | null;
}

/**
 * Forma de respuesta del endpoint `listTasks`: tareas agrupadas por estado
 * (estructura Kanban). Cada clave es un valor de `TaskStatus`.
 */
export class TasksKanbanResponseDto {
  @ApiProperty({ type: [TaskResponseDto] })
  PENDING!: TaskResponseDto[];

  @ApiProperty({ type: [TaskResponseDto] })
  IN_PROGRESS!: TaskResponseDto[];

  @ApiProperty({ type: [TaskResponseDto] })
  DONE!: TaskResponseDto[];

  @ApiProperty({ type: [TaskResponseDto] })
  CANCELLED!: TaskResponseDto[];
}
