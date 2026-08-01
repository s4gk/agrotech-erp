import { Controller, Post, Get, Body, Param, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiCreatedResponse, ApiOkResponse } from '@nestjs/swagger';
import { WeightsService } from './weights.service';
import { CreateWeightDto } from './dto/create-weight.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtPayload } from '../auth/interfaces/jwt-payload.interface';
import {
  WeightRegisterResponseDto,
  WeightHistoryItemResponseDto,
  HerdGmdSummaryResponseDto,
  PaginatedWeightHistoryResponseDto,
} from './dto/responses/weight.response';

@ApiTags('Weights')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller({ path: 'weights', version: '1' })
export class WeightsController {
  constructor(private readonly service: WeightsService) {}

  @Post()
  @ApiOperation({ summary: 'Registrar pesaje — calcula GMD automáticamente' })
  @ApiCreatedResponse({ type: WeightRegisterResponseDto })
  register(@CurrentUser() user: JwtPayload, @Body() dto: CreateWeightDto) {
    return this.service.registerWeight(user.organizationId, dto);
  }

  @Get('animals/:animalId/history')
  @ApiOperation({ summary: 'Historial de pesajes de un animal (sobre { data, meta })' })
  @ApiOkResponse({ type: PaginatedWeightHistoryResponseDto })
  getHistory(
    @Param('animalId') animalId: string,
    @CurrentUser() user: JwtPayload,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.service.getWeightHistory(animalId, user.organizationId, {
      page: page ? +page : undefined,
      limit: limit ? +limit : undefined,
    });
  }

  @Get('farms/:farmId/gmd-summary')
  @ApiOperation({ summary: 'GMD promedio del hato por finca' })
  @ApiOkResponse({ type: HerdGmdSummaryResponseDto })
  getGmdSummary(@Param('farmId') farmId: string, @CurrentUser() user: JwtPayload) {
    return this.service.getHerdGmdSummary(farmId, user.organizationId);
  }
}
