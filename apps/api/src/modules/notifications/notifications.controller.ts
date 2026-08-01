import {
  Controller,
  Get,
  Patch,
  Param,
  Post,
  UseGuards,
  Query,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiOkResponse,
} from '@nestjs/swagger';
import {
  NotificationListResponseDto,
  NotificationResponseDto,
  MarkAllReadResponseDto,
  RecomputeResponseDto,
} from './dto/responses/notification.response';
import { NotificationsService } from './notifications.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtPayload } from '../auth/interfaces/jwt-payload.interface';
import { AlertsGenerator } from './alerts.generator';
import { MilkBatchAlertsGenerator } from './milk-batch-alerts.generator';

@ApiTags('Notifications')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller({ path: 'notifications', version: '1' })
export class NotificationsController {
  constructor(
    private readonly service: NotificationsService,
    private readonly alerts: AlertsGenerator,
    private readonly milkBatchAlerts: MilkBatchAlertsGenerator,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Listar notificaciones de la organización' })
  @ApiOkResponse({ type: NotificationListResponseDto })
  list(
    @CurrentUser() user: JwtPayload,
    @Query('unreadOnly') unreadOnly?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.service.list(user.organizationId, {
      unreadOnly: unreadOnly === 'true',
      page: page ? parseInt(page, 10) : undefined,
      limit: limit ? parseInt(limit, 10) : undefined,
    });
  }

  @Patch(':id/read')
  @ApiOperation({ summary: 'Marcar notificación como leída' })
  @ApiOkResponse({ type: NotificationResponseDto })
  markRead(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.service.markRead(id, user.organizationId);
  }

  @Patch('read-all')
  @ApiOperation({ summary: 'Marcar todas las notificaciones como leídas' })
  @ApiOkResponse({ type: MarkAllReadResponseDto })
  markAllRead(@CurrentUser() user: JwtPayload) {
    return this.service.markAllRead(user.organizationId);
  }

  @Post('recompute')
  @ApiOperation({
    summary:
      'Forzar regeneración de alertas (manual). Normalmente lo hace el cron diario.',
  })
  @ApiOkResponse({ type: RecomputeResponseDto })
  async recompute(@CurrentUser() user: JwtPayload) {
    const general = await this.alerts.generateForOrganization(user.organizationId);
    const milkBatch = await this.milkBatchAlerts.generateForOrganization(user.organizationId);
    return { general, milkBatch };
  }
}
