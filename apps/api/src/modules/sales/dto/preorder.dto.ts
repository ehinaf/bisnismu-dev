import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsEnum,
  IsIn,
  IsISO8601,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  ValidateNested,
} from "class-validator";
import { preorder_stage } from "@bisnismu/db";
import { CreateTransactionItemDto } from "./create-transaction-item.dto";

/** Pesanan diantar ke alamat pelanggan atau diambil sendiri. */
export const PREORDER_TYPES = ["delivery", "takeaway"] as const;
export type PreorderType = (typeof PREORDER_TYPES)[number];

export class PreorderDepositDto {
  @IsUUID()
  payment_channel_id!: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  amount!: number;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  reference_number?: string;
}

export class CreatePreorderDto {
  // Idempotency key — sama seperti CreateTransactionDto.client_ref.
  @IsOptional()
  @IsUUID()
  client_ref?: string;

  @IsUUID()
  outlet_id!: string;

  // Pesanan selalu atas nama pelanggan (DP, kontak pengantaran, kasbon pelunasan).
  @IsUUID()
  customer_id!: string;

  /** Tanggal & jam antar/ambil (ISO 8601). */
  @IsISO8601({ strict: true })
  scheduled_at!: string;

  @IsOptional()
  @IsIn(PREORDER_TYPES)
  order_type?: PreorderType;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  delivery_address?: string;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  delivery_fee?: number;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CreateTransactionItemDto)
  @ArrayMaxSize(500)
  items!: CreateTransactionItemDto[];

  // DP langsung saat pesanan dicatat (opsional).
  @IsOptional()
  @ValidateNested()
  @Type(() => PreorderDepositDto)
  deposit?: PreorderDepositDto;
}

export class UpdatePreorderDto {
  @IsOptional()
  @IsUUID()
  customer_id?: string;

  @IsOptional()
  @IsISO8601({ strict: true })
  scheduled_at?: string;

  @IsOptional()
  @IsIn(PREORDER_TYPES)
  order_type?: PreorderType;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  delivery_address?: string;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  delivery_fee?: number;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;

  // Bila diisi, isi pesanan DIGANTI seluruhnya dan harganya dihitung ulang dengan harga saat ini.
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CreateTransactionItemDto)
  @ArrayMaxSize(500)
  items?: CreateTransactionItemDto[];
}

export class UpdatePreorderStageDto {
  @IsEnum(preorder_stage)
  stage!: preorder_stage;
}

export const PREORDER_LIST_STATUSES = ["active", "completed", "cancelled"] as const;

export class PreorderQueryDto {
  @IsUUID()
  outlet_id!: string;

  @IsOptional()
  @IsIn(PREORDER_LIST_STATUSES)
  status?: (typeof PREORDER_LIST_STATUSES)[number];

  /** Rentang tanggal antar (tanggal lokal usaha, YYYY-MM-DD). */
  @IsOptional()
  @IsDateString()
  from?: string;

  @IsOptional()
  @IsDateString()
  to?: string;
}

export class PreorderNeedsQueryDto {
  @IsUUID()
  outlet_id!: string;

  @IsDateString()
  from!: string;

  @IsDateString()
  to!: string;
}
