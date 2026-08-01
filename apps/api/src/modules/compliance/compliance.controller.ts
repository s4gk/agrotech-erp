import {
  Body,
  Controller,
  Get,
  Param,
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
import { ComplianceService } from './compliance.service';
import { CreateMovementGuideDto } from './dto/compliance.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtPayload } from '../auth/interfaces/jwt-payload.interface';
import {
  SiniganResponseDto,
  VaccinationReportResponseDto,
  MovementGuideResponseDto,
  NextGuideNumberResponseDto,
  MovementGuideDetailResponseDto,
  PaginatedMovementGuideResponseDto,
} from './dto/responses/compliance.response';

@ApiTags('Compliance')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller({ path: 'compliance', version: '1' })
export class ComplianceController {
  constructor(private readonly service: ComplianceService) {}

  @Get('sinigan')
  @ApiOperation({ summary: 'Export inventario para SINIGÁN/SISTRACE (CSV + JSON preview)' })
  @ApiOkResponse({ type: SiniganResponseDto })
  sinigan(
    @CurrentUser() user: JwtPayload,
    @Query('farmId') farmId?: string,
    @Query('cutoffDate') cutoffDate?: string,
  ) {
    return this.service.sinigan(user.organizationId, { farmId, cutoffDate });
  }

  @Get('vaccination-report')
  @ApiOperation({ summary: 'Reporte de vacunación ICA (aftosa/brucelosis)' })
  @ApiOkResponse({ type: VaccinationReportResponseDto })
  vaccinationReport(
    @CurrentUser() user: JwtPayload,
    @Query('vaccine') vaccine?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('farmId') farmId?: string,
  ) {
    return this.service.vaccinationReport(user.organizationId, {
      vaccine,
      from,
      to,
      farmId,
    });
  }

  @Get('movement-guides')
  @ApiOperation({ summary: 'Listar GSMI — sobre { data, meta }' })
  @ApiOkResponse({ type: PaginatedMovementGuideResponseDto })
  listGuides(
    @CurrentUser() user: JwtPayload,
    @Query('farmId') farmId?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.service.listMovementGuides(user.organizationId, farmId, {
      page: page ? +page : undefined,
      limit: limit ? +limit : undefined,
    });
  }

  @Get('movement-guides/next-number')
  @ApiOperation({ summary: 'Sugerir número de guía' })
  @ApiOkResponse({ type: NextGuideNumberResponseDto })
  nextGuideNumber(@CurrentUser() user: JwtPayload) {
    return this.service.generateGuideNumber(user.organizationId);
  }

  @Post('movement-guides')
  @ApiOperation({ summary: 'Crear GSMI' })
  @ApiCreatedResponse({ type: MovementGuideResponseDto })
  createGuide(@CurrentUser() user: JwtPayload, @Body() dto: CreateMovementGuideDto) {
    return this.service.createMovementGuide(user.organizationId, dto);
  }

  @Get('movement-guides/:id')
  @ApiOperation({ summary: 'Detalle de GSMI (con animales hidratados)' })
  @ApiOkResponse({ type: MovementGuideDetailResponseDto })
  findGuide(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.service.findMovementGuide(id, user.organizationId);
  }
}
