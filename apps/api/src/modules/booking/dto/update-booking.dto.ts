import { Type } from "class-transformer";
import { ArrayMinSize, IsArray, IsDateString, IsEnum, IsInt, IsOptional, IsString, IsUUID, MaxLength, Min, ValidateNested, ArrayMaxSize } from "class-validator";
import { booking_status } from "@bisnismu/db";
import { BookingItemDto } from "./create-booking.dto";

export class UpdateBookingDto {
  @IsOptional()
  @IsDateString()
  scheduled_at?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  duration_minutes?: number;

  @IsOptional()
  @IsUUID()
  customer_id?: string | null;

  @IsOptional()
  @IsUUID()
  assigned_to?: string | null;

  @IsOptional()
  @IsEnum(booking_status)
  status?: booking_status;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string | null;

  /** Daftar layanan baru — menggantikan seluruh layanan booking. */
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => BookingItemDto)
  @ArrayMaxSize(100)
  items?: BookingItemDto[];
}
