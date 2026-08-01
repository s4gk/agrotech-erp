import { Controller, Post, Get, Body, Param, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiCreatedResponse, ApiOkResponse } from '@nestjs/swagger';
import { ReproductionService } from './reproduction.service';
import { CreateReproductiveEventDto } from './dto/create-reproductive-event.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtPayload } from '../auth/interfaces/jwt-payload.interface';
import {
  AnimalEventResponseDto,
  ReproductiveKpisResponseDto,
  PaginatedReproductiveEventResponseDto,
} from './dto/responses/reproductive-event.response';

@ApiTags('Reproduction')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller({ path: 'reproduction', version: '1' })
export class ReproductionController {
  constructor(private readonly service: ReproductionService) {}

  @Post('events')
  @ApiOperation({ summary: 'Registrar evento reproductivo (celo, IA, parto, etc.)' })
  @ApiCreatedResponse({ type: AnimalEventResponseDto })
  registerEvent(@CurrentUser() user: JwtPayload, @Body() dto: CreateReproductiveEventDto) {
    return this.service.registerEvent(user.organizationId, dto);
  }

  @Get('animals/:animalId/history')
  @ApiOperation({ summary: 'Historial reproductivo de un animal (sobre { data, meta })' })
  @ApiOkResponse({ type: PaginatedReproductiveEventResponseDto })
  getHistory(
    @Param('animalId') animalId: string,
    @CurrentUser() user: JwtPayload,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.service.getReproductiveHistory(animalId, user.organizationId, {
      page: page ? +page : undefined,
      limit: limit ? +limit : undefined,
    });
  }

  @Get('farms/:farmId/kpis')
  @ApiOperation({ summary: 'KPIs reproductivos del hato: IEP, días abiertos, tasa de preñez' })
  @ApiOkResponse({ type: ReproductiveKpisResponseDto })
  getKpis(@Param('farmId') farmId: string, @CurrentUser() user: JwtPayload) {
    return this.service.getReproductiveKpis(farmId, user.organizationId);
  }
}
