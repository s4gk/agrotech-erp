import {
  IsString,
  IsOptional,
  IsNumber,
  Min,
  Max,
  IsEmail,
  IsDateString,
} from 'class-validator';

export class CreatePartnerDto {
  @IsString() fullName!: string;
  @IsOptional() @IsString() taxId?: string;
  @IsOptional() @IsEmail() email?: string;
  @IsOptional() @IsString() phone?: string;
  @IsOptional() @IsNumber() @Min(0) @Max(100) sharePercent?: number;
  @IsOptional() @IsString() role?: string;
  @IsOptional() @IsDateString() joinedAt?: string;
  @IsOptional() @IsString() notes?: string;
}

export class UpdatePartnerDto {
  @IsOptional() @IsString() fullName?: string;
  @IsOptional() @IsString() taxId?: string;
  @IsOptional() @IsEmail() email?: string;
  @IsOptional() @IsString() phone?: string;
  @IsOptional() @IsNumber() @Min(0) @Max(100) sharePercent?: number;
  @IsOptional() @IsString() role?: string;
  @IsOptional() @IsDateString() joinedAt?: string;
  @IsOptional() @IsString() notes?: string;
  @IsOptional() isActive?: boolean;
}

export class CreateDistributionDto {
  @IsString() periodLabel!: string;
  @IsDateString() periodFrom!: string;
  @IsDateString() periodTo!: string;
  @IsNumber() @Min(0) totalProfit!: number;
  @IsOptional() @IsString() notes?: string;
}
