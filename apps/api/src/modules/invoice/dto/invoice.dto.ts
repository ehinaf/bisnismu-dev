import { Transform, Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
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

const trim = ({ value }: { value: unknown }) => (typeof value === "string" ? value.trim() : value);
/** String kosong = hapus nilai (null). */
const trimOrNull = ({ value }: { value: unknown }) => (typeof value === "string" ? value.trim() || null : value);

/** Maksimal bagian (transaksi) per faktur. */
export const MAX_INVOICE_TRANSACTIONS = 50;

export class InvoiceTransactionInputDto {
  @IsUUID()
  transaction_id!: string;

  /** Judul bagian di faktur, mis. "Perbaikan PC Ruang Sidang 1". Kosong = tanpa judul. */
  @IsOptional()
  @Transform(trimOrNull)
  @IsString()
  @MaxLength(150)
  label?: string | null;
}

export class CreateInvoiceDto {
  @IsOptional()
  @IsUUID()
  customer_id?: string | null;

  @Transform(trim)
  @IsString()
  @Length(1, 150)
  bill_to_name!: string;

  @IsOptional()
  @Transform(trimOrNull)
  @IsString()
  @MaxLength(500)
  bill_to_address?: string | null;

  /** Tanggal faktur (kalender usaha, YYYY-MM-DD); default hari ini. */
  @IsOptional()
  @IsDateString({ strict: true })
  issue_date?: string;

  @IsOptional()
  @IsDateString({ strict: true })
  due_date?: string | null;

  @IsOptional()
  @Transform(trimOrNull)
  @IsString()
  @MaxLength(2000)
  notes?: string | null;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_INVOICE_TRANSACTIONS)
  @ValidateNested({ each: true })
  @Type(() => InvoiceTransactionInputDto)
  transactions!: InvoiceTransactionInputDto[];
}

export class UpdateInvoiceDto {
  @IsOptional()
  @IsUUID()
  customer_id?: string | null;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(1, 150)
  bill_to_name?: string;

  @IsOptional()
  @Transform(trimOrNull)
  @IsString()
  @MaxLength(500)
  bill_to_address?: string | null;

  @IsOptional()
  @IsDateString({ strict: true })
  issue_date?: string;

  @IsOptional()
  @IsDateString({ strict: true })
  due_date?: string | null;

  @IsOptional()
  @Transform(trimOrNull)
  @IsString()
  @MaxLength(2000)
  notes?: string | null;

  /** Bila dikirim, menggantikan seluruh daftar bagian (urutan = urutan di faktur). */
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_INVOICE_TRANSACTIONS)
  @ValidateNested({ each: true })
  @Type(() => InvoiceTransactionInputDto)
  transactions?: InvoiceTransactionInputDto[];
}

export const INVOICE_LIST_STATUSES = ["unpaid", "overdue", "paid", "cancelled"] as const;
export type InvoiceListStatus = (typeof INVOICE_LIST_STATUSES)[number];

export class InvoiceQueryDto {
  @IsOptional()
  @IsIn(INVOICE_LIST_STATUSES)
  status?: InvoiceListStatus;

  @IsOptional()
  @IsUUID()
  customer_id?: string;

  /** Cari nomor faktur atau nama penerima. */
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  search?: string;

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

export class EligibleTransactionsQueryDto {
  @IsOptional()
  @IsUUID()
  customer_id?: string;

  /** Cari nomor transaksi, catatan, atau nama item. */
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  search?: string;

  /** Saat mengubah faktur: transaksi milik faktur ini tetap dianggap bebas. */
  @IsOptional()
  @IsUUID()
  invoice_id?: string;

  /** Hanya transaksi ini (dipisah koma) — untuk mengisi form dari tautan "Faktur" di struk. */
  @IsOptional()
  @Transform(({ value }) => (typeof value === "string" ? value.split(",").filter(Boolean) : value))
  @IsArray()
  @ArrayMaxSize(MAX_INVOICE_TRANSACTIONS)
  @IsUUID("all", { each: true })
  ids?: string[];
}

export class InvoicePaymentDto {
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  amount!: number;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  payment_method?: string;

  @IsOptional()
  @Transform(trimOrNull)
  @IsString()
  @MaxLength(500)
  notes?: string;

  // Hanya untuk pembayaran tunai: sekaligus dicatat sebagai Kas Masuk di laci outlet_id.
  @IsOptional()
  @IsBoolean()
  paid_to_drawer?: boolean;

  @IsOptional()
  @IsUUID()
  outlet_id?: string;
}

export class CancelInvoiceDto {
  @Transform(trim)
  @IsString()
  @Length(3, 255)
  reason!: string;
}
