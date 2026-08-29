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
import { ApiTags, ApiOperation, ApiBearerAuth, ApiOkResponse, ApiCreatedResponse } from '@nestjs/swagger';
import { PaddocksService } from './paddocks.service';
import {
  CreatePaddockDto,
  UpdatePaddockDto,
  StartOccupationDto,
  EndOccupationDto,
} from './dto/paddock.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtPayload } from '../auth/interfaces/jwt-payload.interface';
import {
  PaddockWithOccupationsResponseDto,
  PaginatedPaddockResponseDto,
} from './dto/responses/paddock-with-occupations.response';
import { PaddockSummaryResponseDto } from './dto/responses/paddock-summary.response';
import { PaddockResponseDto } from './dto/responses/paddock.response';
import { PaddockOccupationResponseDto } from './dto/responses/paddock-occupation.response';

@ApiTags('Paddocks')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller({ path: 'farms/:farmId/paddocks', version: '1' })
export class PaddocksController {
  constructor(private readonly service: PaddocksService) {}

  @Get()
  @ApiOperation({ summary: 'Listar potreros de la finca' })
  @ApiOkResponse({ type: PaginatedPaddockResponseDto })
  list(
    @Param('farmId') farmId: string,
    @CurrentUser() user: JwtPayload,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.service.list(farmId, user.organizationId, {
      page: page ? +page : undefined,
      limit: limit ? +limit : undefined,
    });
  }

  @Get('summary')
  @ApiOperation({ summary: 'Resumen de potreros (totales + alertas sobrepastoreo)' })
  @ApiOkResponse({ type: PaddockSummaryResponseDto })
  summary(@Param('farmId') farmId: string, @CurrentUser() user: JwtPayload) {
    return this.service.farmSummary(farmId, user.organizationId);
  }

  @Post()
  @ApiOperation({ summary: 'Crear potrero' })
  @ApiCreatedResponse({ type: PaddockResponseDto })
  create(
    @Param('farmId') farmId: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: CreatePaddockDto,
  ) {
    return this.service.create(farmId, user.organizationId, dto);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Detalle de potrero (incluye historial)' })
  @ApiOkResponse({ type: PaddockWithOccupationsResponseDto })
  findOne(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.service.findOne(id, user.organizationId);
  }

  @Get(':id/animals')
  @ApiOperation({ summary: 'Animales que hay hoy en el potrero' })
  @ApiOkResponse({ description: 'Listado de animales con paddock_id apuntando a este potrero' })
  animals(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.service.animals(id, user.organizationId);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Actualizar potrero' })
  @ApiOkResponse({ type: PaddockResponseDto })
  update(
    @Param('id') id: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: UpdatePaddockDto,
  ) {
    return this.service.update(id, user.organizationId, dto);
  }

  @Patch(':id/available')
  @ApiOperation({ summary: 'Marcar potrero como disponible' })
  @ApiOkResponse({ type: PaddockResponseDto })
  markAvailable(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.service.markAvailable(id, user.organizationId);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Dar de baja potrero' })
  @ApiOkResponse({ type: PaddockResponseDto })
  remove(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.service.remove(id, user.organizationId);
  }

  @Post('occupations')
  @ApiOperation({ summary: 'Iniciar ocupación de un potrero' })
  @ApiCreatedResponse({ type: PaddockOccupationResponseDto })
  startOccupation(@CurrentUser() user: JwtPayload, @Body() dto: StartOccupationDto) {
    return this.service.startOccupation(user.organizationId, dto);
  }

  @Patch('occupations/:id/end')
  @ApiOperation({ summary: 'Finalizar ocupación' })
  @ApiOkResponse({ type: PaddockOccupationResponseDto })
  endOccupation(
    @Param('id') id: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: EndOccupationDto,
  ) {
    return this.service.endOccupation(id, user.organizationId, dto);
  }
}
