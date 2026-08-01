import { IsLatitude, IsLongitude, IsObject } from 'class-validator';

export class SetFarmLocationDto {
  @IsLatitude() latitude!: number;
  @IsLongitude() longitude!: number;
}

export class SetPaddockGeometryDto {
  @IsObject() geometry!: Record<string, unknown>;
}
