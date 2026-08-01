import { Controller, Post, Get, Body, Param, UseGuards } from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
} from '@nestjs/swagger';
import { HealthService } from './health.service';
import { CreateVaccinationDto } from './dto/create-vaccination.dto';
import { CreateTreatmentDto } from './dto/create-treatment.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtPayload } from '../auth/interfaces/jwt-payload.interface';
import {
  RegisterVaccinationResponseDto,
  HealthEventResponseDto,
  WithholdAlertResponseDto,
} from './dto/responses/health.response';

@ApiTags('Health')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller({ path: 'health', version: '1' })
export class HealthController {
  constructor(private readonly service: HealthService) {}

  @Post('vaccinations')
  @ApiOperation({ summary: 'Registrar vacunación (individual o masiva por lote)' })
  @ApiCreatedResponse({ type: RegisterVaccinationResponseDto })
  registerVaccination(@CurrentUser() user: JwtPayload, @Body() dto: CreateVaccinationDto) {
    return this.service.registerVaccination(user.organizationId, dto);
  }

  @Post('treatments')
  @ApiOperation({ summary: 'Registrar tratamiento clínico' })
  @ApiCreatedResponse({ type: HealthEventResponseDto })
  registerTreatment(@CurrentUser() user: JwtPayload, @Body() dto: CreateTreatmentDto) {
    return this.service.registerTreatment(user.organizationId, dto);
  }

  @Get('animals/:animalId/history')
  @ApiOperation({ summary: 'Historial sanitario de un animal' })
  @ApiOkResponse({ type: HealthEventResponseDto, isArray: true })
  getHistory(@Param('animalId') animalId: string, @CurrentUser() user: JwtPayload) {
    return this.service.getHealthHistory(animalId, user.organizationId);
  }

  @Get('withhold-alerts')
  @ApiOperation({ summary: 'Animales con períodos de retiro activos' })
  @ApiOkResponse({ type: WithholdAlertResponseDto, isArray: true })
  getWithholdAlerts(@CurrentUser() user: JwtPayload) {
    return this.service.getActiveWithholds(user.organizationId);
  }
}
