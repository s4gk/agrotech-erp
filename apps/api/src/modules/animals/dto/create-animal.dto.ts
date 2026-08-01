import {
  IsString, IsEnum, IsOptional, IsDateString,
  MaxLength, IsUUID,
} from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { AnimalSex, FemaleAnimalStatus, MaleAnimalStatus } from '@agrotech/shared';

export class CreateAnimalDto {
  @ApiProperty({ example: 'CO-123456789', required: false })
  @IsOptional() @IsString() @MaxLength(50)
  officialTag?: string;

  @ApiProperty({ example: 'A-001', required: false })
  @IsOptional() @IsString() @MaxLength(50)
  privateTag?: string;

  @ApiProperty({ example: 'Lucera', required: false })
  @IsOptional() @IsString() @MaxLength(100)
  name?: string;

  @ApiProperty({ example: 'Brahman', required: false })
  @IsOptional() @IsString() @MaxLength(100)
  breed?: string;

  @ApiProperty({ enum: AnimalSex })
  @IsEnum(AnimalSex)
  sex!: AnimalSex;

  @ApiProperty({ example: '2022-03-15', required: false })
  @IsOptional() @IsDateString()
  birthDate?: string;

  @ApiProperty({ example: 'Gris', required: false })
  @IsOptional() @IsString() @MaxLength(50)
  color?: string;

  @ApiProperty({ example: 'Lunar en oreja derecha', required: false })
  @IsOptional() @IsString() @MaxLength(255)
  marks?: string;

  @ApiProperty({ example: 'Hierro LA', required: false })
  @IsOptional() @IsString() @MaxLength(100)
  brandMark?: string;

  @ApiProperty({ required: false })
  @IsOptional() @IsUUID()
  sireId?: string;

  @ApiProperty({ required: false })
  @IsOptional() @IsUUID()
  damId?: string;

  @ApiProperty({ enum: FemaleAnimalStatus, required: false })
  @IsOptional() @IsEnum(FemaleAnimalStatus)
  femaleStatus?: FemaleAnimalStatus;

  @ApiProperty({ enum: MaleAnimalStatus, required: false })
  @IsOptional() @IsEnum(MaleAnimalStatus)
  maleStatus?: MaleAnimalStatus;
}
