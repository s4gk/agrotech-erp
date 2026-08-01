import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { UserRole } from '@agrotech/shared';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { Roles } from '../../../common/decorators/roles.decorator';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import type { JwtPayload } from '../../auth/interfaces/jwt-payload.interface';
import { ChatbotAdminService } from './chatbot-admin.service';
import { SendTestDto } from './chatbot-admin.dto';

/**
 * Panel de administración del chatbot de WhatsApp. SOLO `OWNER`.
 *
 *   GET   /api/v1/whatsapp-agent/admin/status   → estado del bot + URL webhook
 *   POST  /api/v1/whatsapp-agent/admin/test     → envía un mensaje de prueba
 *
 * (La gestión de teléfonos de las personas vive en el módulo `people`.)
 *
 * Los secretos (claves Twilio/OpenAI) viven en el entorno y NO se exponen aquí:
 * el estado sólo informa banderas (configurado/no configurado).
 */
@ApiTags('whatsapp-agent')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.OWNER)
@Controller({ path: 'whatsapp-agent/admin', version: '1' })
export class ChatbotAdminController {
  constructor(private readonly service: ChatbotAdminService) {}

  @Get('status')
  status() {
    return this.service.status();
  }

  @Post('test')
  sendTest(@CurrentUser() user: JwtPayload, @Body() dto: SendTestDto) {
    return this.service.sendTest(user.organizationId, dto);
  }
}
