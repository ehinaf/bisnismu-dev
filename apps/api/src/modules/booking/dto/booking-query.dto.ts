import { IsDateString, IsOptional, IsUUID } from "class-validator";

export class BookingQueryDto {
  @IsUUID()
  outlet_id!: string;

  @IsOptional()
  @IsDateString()
  from?: string;

  @IsOptional()
  @IsDateString()
  to?: string;
}
