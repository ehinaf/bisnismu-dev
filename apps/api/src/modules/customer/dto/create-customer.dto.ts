import { IsDateString, IsEmail, IsNumber, IsOptional, IsString, Min, MaxLength } from "class-validator";

// Kolom teks & tanggal boleh `null` = dikosongkan.
export class CreateCustomerDto {
  @IsOptional()
  @IsString()
  @MaxLength(150)
  name?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  phone?: string | null;

  @IsOptional()
  @IsEmail()
  email?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  address?: string | null;

  @IsOptional()
  @IsDateString()
  birthday?: string | null;

  @IsOptional()
  @IsNumber()
  @Min(0)
  credit_limit?: number;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string | null;
}
