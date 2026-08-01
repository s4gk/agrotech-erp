import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsOptional,
  IsString,
  IsUUID,
  IsInt,
  Min,
} from 'class-validator';

export class CreateMovementGuideDto {
  @IsUUID() originFarmId!: string;
  @IsString() guideNumber!: string;
  @IsDateString() guideDate!: string;
  @IsString() destinationName!: string;
  @IsOptional() @IsString() destinationCity?: string;
  @IsOptional() @IsString() destinationTaxId?: string;
  @IsOptional() @IsString() transporter?: string;
  @IsOptional() @IsString() transporterPlate?: string;
  @IsOptional() @IsString() motive?: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(2000) @IsUUID('all', { each: true })
  animalIds!: string[];
  @IsInt() @Min(1) headCount!: number;
  @IsOptional() @IsString() notes?: string;
}
