import { IsString, MaxLength, IsOptional } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class CreateOrganizationDto {
  @ApiProperty({ example: 'Ganadería Los Andes S.A.S.' })
  @IsString()
  @MaxLength(200)
  name!: string;

  @ApiProperty({ example: '900123456-1', required: false })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  taxId?: string;

  @ApiProperty({ example: 'CO', required: false })
  @IsOptional()
  @IsString()
  country?: string;
}
