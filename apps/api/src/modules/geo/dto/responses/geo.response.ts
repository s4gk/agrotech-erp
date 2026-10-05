import { ApiProperty } from '@nestjs/swagger';
import { PaddockStatus } from '@prisma/client';

/**
 * DTOs de respuesta (contrato Swagger) del módulo Geo. Espeja los campos
 * reales devueltos por GeoService sin alterar el runtime. Documenta /api/docs.
 */

// ─── Sub-objetos ─────────────────────────────────────────────────────────────

export class GeoMapCenterDto {
  @ApiProperty({ type: Number, description: 'Latitud decimal del centro del mapa' })
  lat!: number;

  @ApiProperty({ type: Number, description: 'Longitud decimal del centro del mapa' })
  lng!: number;
}

export class GeoMapFarmDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ required: false, nullable: true, type: Number })
  latitude?: number | null;

  @ApiProperty({ required: false, nullable: true, type: Number })
  longitude?: number | null;

  @ApiProperty({ required: false, nullable: true, type: Number, description: 'Hectáreas (decimal)' })
  hectares?: number | null;

  @ApiProperty({ required: false, nullable: true, type: Object, description: 'Lindero GeoJSON Polygon [lng,lat]' })
  boundary?: Record<string, unknown> | null;

  @ApiProperty({ required: false, nullable: true, type: Number, description: 'Área medida del lindero (ha)' })
  boundaryAreaHa?: number | null;
}

export class GeoMapPaddockDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ enum: PaddockStatus })
  status!: PaddockStatus;

  @ApiProperty({ required: false, nullable: true })
  mainForage?: string | null;

  @ApiProperty({ required: false, nullable: true, type: Number, description: 'Hectáreas declaradas' })
  hectares?: number | null;

  @ApiProperty({ required: false, nullable: true, type: Number, description: 'Área calculada desde polígono (ha)' })
  areaHa?: number | null;

  @ApiProperty({ required: false, nullable: true, type: Object, description: 'Polígono GeoJSON { type: "Polygon", coordinates: [...] }' })
  geometry?: Record<string, any> | null;

  @ApiProperty({ required: false, nullable: true, type: Number })
  centroidLat?: number | null;

  @ApiProperty({ required: false, nullable: true, type: Number })
  centroidLng?: number | null;
}

// ─── Respuestas de endpoint ───────────────────────────────────────────────────

/** Respuesta de GET /geo/farms/:farmId/map */
export class FarmMapResponseDto {
  @ApiProperty({ type: () => GeoMapFarmDto })
  farm!: GeoMapFarmDto;

  @ApiProperty({ type: () => GeoMapCenterDto })
  center!: GeoMapCenterDto;

  @ApiProperty({ type: () => GeoMapPaddockDto, isArray: true })
  paddocks!: GeoMapPaddockDto[];
}

/** Respuesta de PUT /geo/farms/:farmId/location — devuelve la entidad Farm completa */
export class FarmLocationResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  organizationId!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ required: false, nullable: true })
  location?: string | null;

  @ApiProperty({ required: false, nullable: true })
  municipality?: string | null;

  @ApiProperty({ required: false, nullable: true })
  department?: string | null;

  @ApiProperty({ required: false, nullable: true, type: Number })
  hectares?: number | null;

  @ApiProperty({ required: false, nullable: true, type: Number })
  latitude?: number | null;

  @ApiProperty({ required: false, nullable: true, type: Number })
  longitude?: number | null;

  @ApiProperty({ required: false, nullable: true, type: Object })
  boundary?: Record<string, unknown> | null;

  @ApiProperty({ required: false, nullable: true, type: Number })
  boundaryAreaHa?: number | null;

  @ApiProperty()
  isActive!: boolean;

  @ApiProperty({ format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: Date;
}

/** Respuesta de PUT /geo/paddocks/:paddockId/geometry y DELETE /geometry
 *  — devuelve la entidad Paddock completa */
export class PaddockResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  organizationId!: string;

  @ApiProperty({ format: 'uuid' })
  farmId!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ required: false, nullable: true, type: Number })
  hectares?: number | null;

  @ApiProperty({ required: false, nullable: true })
  mainForage?: string | null;

  @ApiProperty({ enum: PaddockStatus })
  status!: PaddockStatus;

  @ApiProperty({ required: false, nullable: true, type: Object, description: 'Polígono GeoJSON Polygon' })
  geometry?: Record<string, any> | null;

  @ApiProperty({ required: false, nullable: true, type: Number })
  areaHa?: number | null;

  @ApiProperty({ required: false, nullable: true, type: Number })
  centroidLat?: number | null;

  @ApiProperty({ required: false, nullable: true, type: Number })
  centroidLng?: number | null;

  @ApiProperty({ required: false, nullable: true })
  notes?: string | null;

  @ApiProperty()
  isActive!: boolean;

  @ApiProperty({ format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: Date;
}

/** Respuesta de GET /geo/farms/:farmId/weather */
export class WeatherResponseDto {
  @ApiProperty({ format: 'uuid' })
  farmId!: string;

  @ApiProperty()
  farmName!: string;

  @ApiProperty({ type: Number })
  latitude!: number;

  @ApiProperty({ type: Number })
  longitude!: number;

  @ApiProperty({ required: false, nullable: true, type: Object, description: 'Bloque current de Open-Meteo' })
  current?: Record<string, any> | null;

  @ApiProperty({ required: false, nullable: true, type: Object, description: 'Unidades de los campos current' })
  currentUnits?: Record<string, any> | null;

  @ApiProperty({ required: false, nullable: true, type: Object, description: 'Bloque daily de Open-Meteo (7 días)' })
  daily?: Record<string, any> | null;

  @ApiProperty({ required: false, nullable: true, type: Object, description: 'Unidades de los campos daily' })
  dailyUnits?: Record<string, any> | null;
}
