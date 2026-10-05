import { Body, Controller, Delete, HttpCode, HttpStatus, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtPayload } from '../auth/interfaces/jwt-payload.interface';
import { OkResponseDto } from '../auth/dto/responses/auth.response';
import { RegistrarDispositivoDto } from './dto/registrar-dispositivo.dto';
import { PushService } from './push.service';

/**
 * Teléfonos con la app nativa que reciben notificaciones push. Cada usuario
 * solo registra y borra los suyos (cualquier rol: el aviso es para quien
 * trabaja con el teléfono).
 */
@ApiTags('Dispositivos')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller({ path: 'devices', version: '1' })
export class DispositivosController {
  constructor(private readonly push: PushService) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Registrar el token push de este teléfono para el usuario actual' })
  @ApiOkResponse({ type: OkResponseDto })
  registrar(@CurrentUser() user: JwtPayload, @Body() dto: RegistrarDispositivoDto) {
    return this.push.registrar(user.sub, user.organizationId, dto.token, dto.platform);
  }

  @Delete(':token')
  @ApiOperation({ summary: 'Dejar de recibir push en este teléfono (al cerrar sesión)' })
  @ApiOkResponse({ type: OkResponseDto })
  borrar(@CurrentUser() user: JwtPayload, @Param('token') token: string) {
    return this.push.borrar(user.sub, token);
  }
}
