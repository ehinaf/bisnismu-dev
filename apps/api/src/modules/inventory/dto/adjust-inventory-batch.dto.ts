import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from "class-validator";

export const MAX_BATCH_LINES = 200;

/** Satu baris penyesuaian massal: isi tepat salah satu `delta` / `new_quantity`. */
export class AdjustBatchLineDto {
  @IsUUID()
  item_id!: string;

  @IsOptional()
  @IsUUID()
  variant_id?: string;

  @ValidateIf((o: AdjustBatchLineDto) => o.delta === undefined)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  new_quantity?: number;

  @ValidateIf((o: AdjustBatchLineDto) => o.new_quantity === undefined)
  @IsNumber({ maxDecimalPlaces: 3 })
  delta?: number;
}

/** Banyak barang, satu alasan, satu transaksi: semua tersimpan atau tidak sama sekali. */
export class AdjustInventoryBatchDto {
  @IsUUID()
  outlet_id!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(255)
  reason!: string;

  @IsOptional()
  @IsIn(["adjustment", "waste"])
  movement_type?: "adjustment" | "waste";

  /** Idempotency key satu kiriman (dipakai bersama oleh semua baris). */
  @IsUUID()
  client_ref!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_BATCH_LINES)
  @ValidateNested({ each: true })
  @Type(() => AdjustBatchLineDto)
  lines!: AdjustBatchLineDto[];
}
