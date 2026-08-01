import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { UserRole } from '@agrotech/shared';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { JwtPayload } from '../auth/interfaces/jwt-payload.interface';
import { PeopleService } from './people.service';
import { SetPhoneDto } from './people.dto';

/**
 * Directorio de personas (usuarios + trabajadores) con su teléfono de WhatsApp.
 * Acceso de gestión: OWNER y FOREMAN.
 *
 *   GET   /api/v1/people        → { users[], workers[] }
 *   PATCH /api/v1/people/phone  → asigna el teléfono (obligatorio)
 */
@ApiTags('people')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.OWNER, UserRole.FOREMAN)
@Controller({ path: 'people', version: '1' })
export class PeopleController {
  constructor(private readonly service: PeopleService) {}

  @Get()
  list(@CurrentUser() user: JwtPayload) {
    return this.service.list(user.organizationId);
  }

  @Patch('phone')
  setPhone(@CurrentUser() user: JwtPayload, @Body() dto: SetPhoneDto) {
    return this.service.setPhone(user.organizationId, dto);
  }
}
