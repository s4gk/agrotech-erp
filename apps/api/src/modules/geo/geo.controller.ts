import { Body, Controller, Delete, Get, Param, Put, UseGuards } from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiOkResponse,
} from '@nestjs/swagger';
import { GeoService } from './geo.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtPayload } from '../auth/interfaces/jwt-payload.interface';
import { SetFarmLocationDto, SetPaddockGeometryDto } from './dto/geo.dto';
import {
  FarmMapResponseDto,
  FarmLocationResponseDto,
  PaddockResponseDto,
  WeatherResponseDto,
} from './dto/responses/geo.response';

@ApiTags('Geo')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller({ path: 'geo', version: '1' })
export class GeoController {
  constructor(private readonly service: GeoService) {}

  @Get('farms/:farmId/map')
  @ApiOperation({ summary: 'Potreros georreferenciados + centro del mapa de la finca' })
  @ApiOkResponse({ type: FarmMapResponseDto })
  farmMap(@Param('farmId') farmId: string, @CurrentUser() user: JwtPayload) {
    return this.service.farmMap(user.organizationId, farmId);
  }

  @Put('farms/:farmId/location')
  @ApiOperation({ summary: 'Fijar coordenadas (lat/lng) de la finca' })
  @ApiOkResponse({ type: FarmLocationResponseDto })
  setFarmLocation(
    @Param('farmId') farmId: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: SetFarmLocationDto,
  ) {
    return this.service.setFarmLocation(user.organizationId, farmId, dto.latitude, dto.longitude);
  }

  @Put('farms/:farmId/boundary')
  @ApiOperation({ summary: 'Guardar el lindero (polígono GeoJSON) de la finca; calcula su área' })
  @ApiOkResponse({ type: FarmLocationResponseDto })
  setFarmBoundary(
    @Param('farmId') farmId: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: SetPaddockGeometryDto,
  ) {
    return this.service.setFarmBoundary(user.organizationId, farmId, dto.geometry);
  }

  @Delete('farms/:farmId/boundary')
  @ApiOperation({ summary: 'Borrar el lindero de la finca' })
  @ApiOkResponse({ type: FarmLocationResponseDto })
  clearFarmBoundary(@Param('farmId') farmId: string, @CurrentUser() user: JwtPayload) {
    return this.service.clearFarmBoundary(user.organizationId, farmId);
  }

  @Put('paddocks/:paddockId/geometry')
  @ApiOperation({ summary: 'Guardar polígono GeoJSON del potrero (calcula área y centroide)' })
  @ApiOkResponse({ type: PaddockResponseDto })
  setPaddockGeometry(
    @Param('paddockId') paddockId: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: SetPaddockGeometryDto,
  ) {
    return this.service.setPaddockGeometry(user.organizationId, paddockId, dto.geometry);
  }

  @Delete('paddocks/:paddockId/geometry')
  @ApiOperation({ summary: 'Borrar polígono del potrero' })
  @ApiOkResponse({ type: PaddockResponseDto })
  clearPaddockGeometry(@Param('paddockId') paddockId: string, @CurrentUser() user: JwtPayload) {
    return this.service.clearPaddockGeometry(user.organizationId, paddockId);
  }

  @Get('farms/:farmId/weather')
  @ApiOperation({ summary: 'Pronóstico de clima (Open-Meteo) para la finca' })
  @ApiOkResponse({ type: WeatherResponseDto })
  weather(@Param('farmId') farmId: string, @CurrentUser() user: JwtPayload) {
    return this.service.weather(user.organizationId, farmId);
  }
}
