import {
  IsString,
  IsOptional,
  IsNumber,
  Min,
  IsEnum,
  IsUUID,
  IsDateString,
} from 'class-validator';
import { TaskPriority, TaskStatus, WorkLogKind } from '@prisma/client';

export class CreateWorkerDto {
  @IsString() fullName!: string;
  @IsOptional() @IsUUID() farmId?: string;
  @IsOptional() @IsString() documentNumber?: string;
  @IsOptional() @IsString() role?: string;
  @IsOptional() @IsString() phone?: string;
  @IsOptional() @IsNumber() @Min(0) baseSalary?: number;
  @IsOptional() @IsDateString() hireDate?: string;
}

export class UpdateWorkerDto {
  @IsOptional() @IsString() fullName?: string;
  @IsOptional() @IsString() documentNumber?: string;
  @IsOptional() @IsString() role?: string;
  @IsOptional() @IsString() phone?: string;
  @IsOptional() @IsNumber() @Min(0) baseSalary?: number;
}

export class CreateWorkLogDto {
  @IsUUID() workerId!: string;
  @IsDateString() workDate!: string;
  @IsNumber() @Min(0.1) hours!: number;
  @IsOptional() @IsEnum(WorkLogKind) kind?: WorkLogKind;
  @IsOptional() @IsString() notes?: string;
}

export class CreateTaskDto {
  @IsString() title!: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsUUID() workerId?: string;
  @IsOptional() @IsDateString() dueDate?: string;
  @IsOptional() @IsEnum(TaskPriority) priority?: TaskPriority;
}

export class UpdateTaskDto {
  @IsOptional() @IsString() title?: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsUUID() workerId?: string;
  @IsOptional() @IsDateString() dueDate?: string;
  @IsOptional() @IsEnum(TaskPriority) priority?: TaskPriority;
  @IsOptional() @IsEnum(TaskStatus) status?: TaskStatus;
}
