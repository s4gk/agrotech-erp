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
import { UserRole } from '@agrotech/shared';
import { PartnersService } from './partners.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtPayload } from '../auth/interfaces/jwt-payload.interface';
import { CreatePartnerDto, UpdatePartnerDto, CreateDistributionDto } from './dto/partners.dto';
import { PartnerResponseDto, PartnerListResponseDto } from './dto/responses/partner.response';
import {
  ProfitDistributionResponseDto,
  PaginatedProfitDistributionResponseDto,
} from './dto/responses/profit-distribution.response';

@ApiTags('Partners')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.OWNER, UserRole.ACCOUNTANT)
@Controller({ path: 'partners', version: '1' })
export class PartnersController {
  constructor(private readonly service: PartnersService) {}

  @Get()
  @ApiOperation({ summary: 'Listar socios/inversores' })
  @ApiOkResponse({ type: PartnerListResponseDto })
  list(@CurrentUser() user: JwtPayload) {
    return this.service.list(user.organizationId);
  }

  @Post()
  @ApiOperation({ summary: 'Crear socio' })
  @ApiCreatedResponse({ type: PartnerResponseDto })
  create(@CurrentUser() user: JwtPayload, @Body() dto: CreatePartnerDto) {
    return this.service.create(user.organizationId, dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Actualizar socio' })
  @ApiOkResponse({ type: PartnerResponseDto })
  update(@Param('id') id: string, @CurrentUser() user: JwtPayload, @Body() dto: UpdatePartnerDto) {
    return this.service.update(id, user.organizationId, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Eliminar socio' })
  @ApiOkResponse({ type: PartnerResponseDto, description: 'Socio eliminado (devuelve la entidad eliminada)' })
  remove(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.service.remove(id, user.organizationId);
  }

  @Get('distributions/all')
  @ApiOperation({ summary: 'Listar distribuciones de utilidades — sobre { data, meta }' })
  @ApiOkResponse({ type: PaginatedProfitDistributionResponseDto })
  listDistributions(
    @CurrentUser() user: JwtPayload,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.service.listDistributions(user.organizationId, {
      page: page ? +page : undefined,
      limit: limit ? +limit : undefined,
    });
  }

  @Post('distributions')
  @ApiOperation({ summary: 'Crear distribución de utilidades (reparte según participación)' })
  @ApiCreatedResponse({ type: ProfitDistributionResponseDto })
  createDistribution(@CurrentUser() user: JwtPayload, @Body() dto: CreateDistributionDto) {
    return this.service.createDistribution(user.organizationId, dto);
  }

  @Delete('distributions/:id')
  @ApiOperation({ summary: 'Eliminar distribución' })
  @ApiOkResponse({ type: ProfitDistributionResponseDto, description: 'Distribución eliminada (devuelve la entidad eliminada)' })
  removeDistribution(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.service.removeDistribution(id, user.organizationId);
  }
}
