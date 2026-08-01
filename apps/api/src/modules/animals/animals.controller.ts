import {
  Controller, Get, Post, Patch, Delete,
  Body, Param, Query, UseGuards, HttpCode, HttpStatus,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiOkResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
} from '@nestjs/swagger';
import { AnimalResponseDto, AnimalListResponseDto } from './dto/responses/animal.response';
import { AnimalsService } from './animals.service';
import { CreateAnimalDto } from './dto/create-animal.dto';
import { QueryAnimalsDto } from './dto/query-animals.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtPayload } from '../auth/interfaces/jwt-payload.interface';

@ApiTags('Animals')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller({ path: 'farms/:farmId/animals', version: '1' })
export class AnimalsController {
  constructor(private readonly service: AnimalsService) {}

  @Post()
  @ApiOperation({ summary: 'Registrar animal' })
  @ApiCreatedResponse({ type: AnimalResponseDto })
  create(
    @Param('farmId') farmId: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: CreateAnimalDto,
  ) {
    return this.service.create(farmId, user.organizationId, dto);
  }

  @Get()
  @ApiOperation({ summary: 'Listar animales de la finca (paginado, filtrable)' })
  @ApiOkResponse({ type: AnimalListResponseDto })
  findAll(
    @Param('farmId') farmId: string,
    @CurrentUser() user: JwtPayload,
    @Query() query: QueryAnimalsDto,
  ) {
    return this.service.findAll(farmId, user.organizationId, query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Detalle de animal con historial de eventos' })
  @ApiOkResponse({ type: AnimalResponseDto })
  findOne(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.service.findOne(id, user.organizationId);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Actualizar datos del animal' })
  @ApiOkResponse({ type: AnimalResponseDto })
  update(
    @Param('id') id: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: Partial<CreateAnimalDto>,
  ) {
    return this.service.update(id, user.organizationId, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Dar de baja (soft delete) al animal' })
  @ApiNoContentResponse({ description: 'Animal dado de baja correctamente' })
  remove(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.service.softDelete(id, user.organizationId);
  }
}
