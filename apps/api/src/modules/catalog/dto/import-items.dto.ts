import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from "class-validator";

/** Maksimal baris per impor — cukup untuk katalog toko, tetap dalam satu transaksi DB. */
export const MAX_IMPORT_ROWS = 1000;

// Uang & jumlah dikirim sebagai string desimal (aturan #1: tidak lewat float).
const MONEY = /^\d{1,12}(\.\d{1,2})?$/;
const QTY = /^\d{1,11}(\.\d{1,3})?$/;

export class ImportItemRowDto {
  /** Nomor baris di file (untuk pesan galat). */
  @IsInt()
  @Min(1)
  line!: number;

  @IsString()
  @MinLength(1)
  @MaxLength(150)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  category?: string;

  /** Simbol satuan (pcs, kg, porsi). Belum ada = dibuat otomatis. */
  @IsOptional()
  @IsString()
  @MaxLength(10)
  unit?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  sku?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  barcode?: string;

  @Matches(MONEY, { message: "Harga jual harus angka rupiah" })
  price!: string;

  @IsOptional()
  @Matches(MONEY, { message: "Harga modal harus angka rupiah" })
  cost?: string;

  @IsOptional()
  @IsIn(["product", "service", "ingredient"])
  type?: "product" | "service" | "ingredient";

  /** Stok awal di outlet terpilih. */
  @IsOptional()
  @Matches(QTY, { message: "Stok awal harus angka" })
  stock?: string;

  /** Batas stok menipis (semua outlet). */
  @IsOptional()
  @Matches(QTY, { message: "Stok minimum harus angka" })
  reorder_level?: string;
}

export class ImportItemsDto {
  /** Outlet penerima stok awal. Wajib bila ada baris berstok awal. */
  @IsOptional()
  @IsUUID()
  outlet_id?: string;

  /** true = hanya periksa & kembalikan pratinjau, tidak menyimpan apa pun. */
  @IsOptional()
  @IsBoolean()
  dry_run?: boolean;

  @IsArray()
  @ArrayMinSize(1, { message: "File tidak berisi produk" })
  @ArrayMaxSize(MAX_IMPORT_ROWS, { message: `Maksimal ${MAX_IMPORT_ROWS} produk per impor` })
  @ValidateNested({ each: true })
  @Type(() => ImportItemRowDto)
  rows!: ImportItemRowDto[];
}
