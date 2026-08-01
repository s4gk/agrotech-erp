import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiOkResponse,
  ApiCreatedResponse,
} from '@nestjs/swagger';
import { WorkforceService } from './workforce.service';
import { WorkerResponseDto, PaginatedWorkerResponseDto } from './dto/responses/worker.response';
import { WorkLogResponseDto } from './dto/responses/work-log.response';
import { TaskResponseDto, TasksKanbanResponseDto } from './dto/responses/task.response';
import { PayrollSummaryResponseDto } from './dto/responses/payroll-summary.response';
import {
  CreateWorkerDto,
  UpdateWorkerDto,
  CreateWorkLogDto,
  CreateTaskDto,
  UpdateTaskDto,
} from './dto/workforce.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtPayload } from '../auth/interfaces/jwt-payload.interface';

@ApiTags('Workforce')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller({ path: '', version: '1' })
export class WorkforceController {
  constructor(private readonly service: WorkforceService) {}

  // workers
  @Get('workers')
  @ApiOperation({ summary: 'Listar trabajadores (sobre { data, meta })' })
  @ApiOkResponse({ type: PaginatedWorkerResponseDto })
  listWorkers(
    @CurrentUser() user: JwtPayload,
    @Query('farmId') farmId?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.service.listWorkers(user.organizationId, farmId, {
      page: page ? +page : undefined,
      limit: limit ? +limit : undefined,
    });
  }

  @Post('workers')
  @ApiOperation({ summary: 'Crear trabajador' })
  @ApiCreatedResponse({ type: WorkerResponseDto })
  createWorker(@CurrentUser() user: JwtPayload, @Body() dto: CreateWorkerDto) {
    return this.service.createWorker(user.organizationId, dto);
  }

  @Patch('workers/:id')
  @ApiOperation({ summary: 'Actualizar trabajador' })
  @ApiOkResponse({ type: WorkerResponseDto })
  updateWorker(
    @Param('id') id: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: UpdateWorkerDto,
  ) {
    return this.service.updateWorker(id, user.organizationId, dto);
  }

  @Delete('workers/:id')
  @ApiOperation({ summary: 'Dar de baja trabajador' })
  @ApiOkResponse({ type: WorkerResponseDto })
  removeWorker(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.service.removeWorker(id, user.organizationId);
  }

  // work logs
  @Get('work-logs')
  @ApiOperation({ summary: 'Listar jornales' })
  @ApiOkResponse({ type: WorkLogResponseDto, isArray: true })
  listWorkLogs(
    @CurrentUser() user: JwtPayload,
    @Query('workerId') workerId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.service.listWorkLogs(user.organizationId, { workerId, from, to });
  }

  @Post('work-logs')
  @ApiOperation({ summary: 'Registrar jornal' })
  @ApiCreatedResponse({ type: WorkLogResponseDto })
  createWorkLog(@CurrentUser() user: JwtPayload, @Body() dto: CreateWorkLogDto) {
    return this.service.createWorkLog(user.organizationId, dto);
  }

  @Get('work-logs/payroll/:year/:month')
  @ApiOperation({ summary: 'Resumen mensual de jornales por trabajador' })
  @ApiOkResponse({ type: PayrollSummaryResponseDto, isArray: true })
  monthlyPayroll(
    @Param('year') year: string,
    @Param('month') month: string,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.service.monthlyPayroll(user.organizationId, +year, +month);
  }

  // tasks (Kanban)
  @Get('farms/:farmId/tasks')
  @ApiOperation({ summary: 'Listar tareas agrupadas por estado (Kanban)' })
  @ApiOkResponse({ type: TasksKanbanResponseDto })
  listTasks(@Param('farmId') farmId: string, @CurrentUser() user: JwtPayload) {
    return this.service.listTasks(farmId, user.organizationId);
  }

  @Post('farms/:farmId/tasks')
  @ApiOperation({ summary: 'Crear tarea' })
  @ApiCreatedResponse({ type: TaskResponseDto })
  createTask(
    @Param('farmId') farmId: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: CreateTaskDto,
  ) {
    return this.service.createTask(farmId, user.organizationId, dto);
  }

  @Patch('tasks/:id')
  @ApiOperation({ summary: 'Actualizar tarea (cambio de estado, asignación, etc.)' })
  @ApiOkResponse({ type: TaskResponseDto })
  updateTask(
    @Param('id') id: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: UpdateTaskDto,
  ) {
    return this.service.updateTask(id, user.organizationId, dto);
  }

  @Delete('tasks/:id')
  @ApiOperation({ summary: 'Eliminar tarea' })
  @ApiOkResponse({ type: TaskResponseDto })
  removeTask(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.service.removeTask(id, user.organizationId);
  }
}
