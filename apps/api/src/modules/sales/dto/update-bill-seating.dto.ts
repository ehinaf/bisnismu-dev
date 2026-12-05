import { IsInt, IsOptional, IsUUID, Max, Min } from "class-validator";

/** PATCH /transactions/:id/seating — pindah meja / ubah jumlah tamu open bill. */
export class UpdateBillSeatingDto {
  @IsOptional()
  @IsUUID()
  dining_table_id?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1000)
  guest_count?: number;
}
