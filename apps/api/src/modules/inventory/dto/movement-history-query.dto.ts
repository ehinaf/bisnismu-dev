import { Type } from "class-transformer";
import { IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min } from "class-validator";
import { stock_movement_type } from "@bisnismu/db";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Filter & paginasi halaman Riwayat Stok. Tanggal = kalender zona waktu usaha. */
export class MovementHistoryQueryDto {
  @IsUUID()
  outlet_id!: string;

  @IsOptional()
  @Matches(DATE, { message: "from harus berformat YYYY-MM-DD" })
  from?: string;

  @IsOptional()
  @Matches(DATE, { message: "to harus berformat YYYY-MM-DD" })
  to?: string;

  @IsOptional()
  @IsIn(Object.values(stock_movement_type))
  type?: stock_movement_type;

  @IsOptional()
  @IsUUID()
  user_id?: string;

  /** Kata kunci nama barang, varian, atau SKU. */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  page_size?: number;
}
