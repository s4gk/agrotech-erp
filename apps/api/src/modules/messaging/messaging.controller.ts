import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiOkResponse,
  ApiCreatedResponse,
} from '@nestjs/swagger';
import { MessagingService } from './messaging.service';
import { SendMessageDto } from './dto/messaging.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtPayload } from '../auth/interfaces/jwt-payload.interface';
import { MessageLogResponseDto, MessagingStatusResponseDto } from './dto/responses/message-log.response';

@ApiTags('Messaging')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller({ path: 'messaging', version: '1' })
export class MessagingController {
  constructor(private readonly service: MessagingService) {}

  @Get('status')
  @ApiOperation({ summary: 'Estado del proveedor de mensajería (Twilio configurado o stub)' })
  @ApiOkResponse({ type: MessagingStatusResponseDto })
  status() {
    return this.service.status();
  }

  @Get('logs')
  @ApiOperation({ summary: 'Bandeja de salida: últimos mensajes' })
  @ApiOkResponse({ type: MessageLogResponseDto, isArray: true })
  logs(@CurrentUser() user: JwtPayload) {
    return this.service.recentLogs(user.organizationId);
  }

  @Post('send')
  @ApiOperation({ summary: 'Enviar mensaje WhatsApp o SMS vía Twilio' })
  @ApiCreatedResponse({ type: MessageLogResponseDto })
  send(@CurrentUser() user: JwtPayload, @Body() dto: SendMessageDto) {
    return this.service.send(user.organizationId, dto);
  }
}
