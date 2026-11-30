import { IsDateString, IsUUID } from "class-validator";

export class BookingSummaryQueryDto {
  @IsUUID()
  outlet_id!: string;

  /** Batas "hari ini" menurut jam perangkat pemakai (ISO). */
  @IsDateString()
  day_start!: string;

  @IsDateString()
  day_end!: string;
}
