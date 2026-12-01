import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  IsUUID,
  Length,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from "class-validator";
import { PurchaseOrderLineDto } from "./create-purchase-order.dto";

export class PurchaseOrderReceiveLineDto {
  @IsUUID()
  id!: string;

  @IsNumber({ maxDecimalPlaces: 3 })
  @IsPositive()
  quantity!: number;

  /** Harga di nota bila berbeda dari PO — berlaku untuk sisa baris ini juga. */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  unit_cost?: number;
}

export class ReceivePurchaseOrderDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique((line: PurchaseOrderReceiveLineDto) => line.id)
  @ValidateNested({ each: true })
  @Type(() => PurchaseOrderReceiveLineDto)
  @ArrayMaxSize(500)
  items!: Array<PurchaseOrderReceiveLineDto & { id: string }>;
}

/** Hanya untuk PO draft. null = kosongkan. `items` mengganti seluruh baris. */
export class UpdatePurchaseOrderDto {
  @IsOptional()
  @IsUUID()
  outlet_id?: string;

  @IsOptional()
  @IsUUID()
  supplier_id?: string | null;

  @IsOptional()
  @IsDateString()
  due_date?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string | null;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(300)
  @ArrayUnique((line: PurchaseOrderLineDto) => `${line.item_id}:${line.variant_id ?? ""}`)
  @ValidateNested({ each: true })
  @Type(() => PurchaseOrderLineDto)
  items?: PurchaseOrderLineDto[];
}

/** Tutup PO yang diterima sebagian: sisa barang tidak akan datang. */
export class ClosePurchaseOrderDto {
  @IsString()
  @Length(3, 255)
  reason!: string;
}

export class ListPurchaseOrdersQueryDto {
  /** ISO waktu: PO yang dibuat sebelum ini (halaman berikutnya). */
  @IsOptional()
  @IsDateString()
  before?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number;

  @IsOptional()
  @IsUUID()
  supplier_id?: string;
}

export const PURCHASE_PAYMENT_METHODS = ["cash", "transfer", "other"] as const;

export class PayPurchaseOrderDto {
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  amount!: number;

  @IsIn(PURCHASE_PAYMENT_METHODS)
  method!: (typeof PURCHASE_PAYMENT_METHODS)[number];

  /** true = sekaligus catat Kas Keluar di laci shift yang terbuka di outlet PO. Hanya untuk tunai. */
  @IsOptional()
  @IsBoolean()
  paid_from_drawer?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  notes?: string;

  /** Tanggal bayar (YYYY-MM-DD) bila bukan hari ini; tidak boleh tanggal depan. */
  @IsOptional()
  @IsDateString()
  paid_on?: string;
}

export class CancelPurchasePaymentDto {
  @IsString()
  @Length(3, 255)
  reason!: string;
}

export class PurchaseOrderReturnLineDto {
  @IsUUID()
  id!: string;

  @IsNumber({ maxDecimalPlaces: 3 })
  @IsPositive()
  quantity!: number;
}

/** Retur barang yang sudah diterima ke supplier: stok berkurang, tagihan turun. */
export class ReturnPurchaseOrderDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique((line: PurchaseOrderReturnLineDto) => line.id)
  @ValidateNested({ each: true })
  @Type(() => PurchaseOrderReturnLineDto)
  @ArrayMaxSize(500)
  items!: PurchaseOrderReturnLineDto[];

  @IsString()
  @Length(3, 255)
  reason!: string;
}

/** Uang yang dikembalikan supplier (lebih bayar setelah retur/harga turun). */
export class RefundPurchaseOrderDto {
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  amount!: number;

  @IsIn(PURCHASE_PAYMENT_METHODS)
  method!: (typeof PURCHASE_PAYMENT_METHODS)[number];

  /** true = tunai dimasukkan ke laci shift yang terbuka (Kas Masuk). */
  @IsOptional()
  @IsBoolean()
  to_drawer?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  notes?: string;

  @IsOptional()
  @IsDateString()
  paid_on?: string;
}
