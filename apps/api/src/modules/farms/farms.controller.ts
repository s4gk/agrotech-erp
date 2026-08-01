import { Controller, Get, Post, Patch, Body, Param, Query, UseGuards } from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiOkResponse,
  ApiCreatedResponse,
} from '@nestjs/swagger';
import { FarmsService } from './farms.service';
import { CreateFarmDto } from './dto/create-farm.dto';
import { FarmResponseDto, PaginatedFarmResponseDto } from './dto/responses/farm.response';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtPayload } from '../auth/interfaces/jwt-payload.interface';

@ApiTags('Farms')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller({ path: 'organizations/:orgId/farms', version: '1' })
export class FarmsController {
  constructor(private readonly service: FarmsService) {}

  @Post()
  @ApiOperation({ summary: 'Crear nueva finca' })
  @ApiCreatedResponse({ type: FarmResponseDto })
  create(
    @Param('orgId') orgId: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: CreateFarmDto,
  ) {
    return this.service.create(orgId, user.sub, dto);
  }

  @Get()
  @ApiOperation({ summary: 'Listar fincas de la organización' })
  @ApiOkResponse({ type: PaginatedFarmResponseDto })
  findAll(
    @Param('orgId') orgId: string,
    @CurrentUser() user: JwtPayload,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.service.findAll(orgId, user.sub, {
      page: page ? +page : undefined,
      limit: limit ? +limit : undefined,
    });
  }

  @Get(':id')
  @ApiOperation({ summary: 'Obtener una finca' })
  @ApiOkResponse({ type: FarmResponseDto })
  findOne(
    @Param('orgId') orgId: string,
    @Param('id') id: string,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.service.findOne(id, orgId, user.sub);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Actualizar datos de la finca' })
  @ApiOkResponse({ type: FarmResponseDto })
  update(
    @Param('orgId') orgId: string,
    @Param('id') id: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: Partial<CreateFarmDto>,
  ) {
    return this.service.update(id, orgId, user.sub, dto);
  }
}
