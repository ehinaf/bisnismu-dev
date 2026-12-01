import type { ImportItemRow } from "@/lib/types";

/**
 * Impor produk dari spreadsheet: file CSV (Excel "Simpan sebagai CSV" — Excel
 * berbahasa Indonesia memakai titik koma) atau sel yang ditempel langsung dari
 * Excel/Google Sheets (dipisah tab). Pemeriksaan isi (duplikat, SKU, dsb.)
 * dilakukan server lewat pratinjau; di sini hanya membaca tabel & angka.
 */

export type ImportField = keyof Omit<ImportItemRow, "line">;

export const IMPORT_COLUMNS: Array<{ field: ImportField; header: string; required?: boolean; hint: string }> = [
  { field: "name", header: "Nama", required: true, hint: "Nama produk seperti tampil di kasir" },
  { field: "category", header: "Kategori", hint: "Belum ada = dibuat otomatis" },
  { field: "price", header: "Harga jual", required: true, hint: "Boleh ditulis 15000, 15.000, atau Rp 15.000" },
  { field: "cost", header: "Harga modal", hint: "Untuk menghitung laba" },
  { field: "unit", header: "Satuan", hint: "pcs, kg, porsi… Belum ada = dibuat otomatis" },
  { field: "sku", header: "SKU", hint: "Kode produk; harus unik" },
  { field: "barcode", header: "Barcode", hint: "Angka di bawah kode batang" },
  { field: "type", header: "Jenis", hint: "barang (bawaan), jasa, atau bahan" },
  { field: "stock", header: "Stok awal", hint: "Masuk ke outlet yang dipilih; desimal pakai koma (2,5)" },
  { field: "reorder_level", header: "Stok minimum", hint: "Batas peringatan stok menipis" },
];

const ALIASES: Record<ImportField, string[]> = {
  name: ["nama", "namaproduk", "namabarang", "produk", "barang", "name", "item", "namaitem", "menu"],
  category: ["kategori", "category", "kelompok", "golongan"],
  price: ["hargajual", "harga", "price", "hargajualrp", "hargarp", "sellingprice"],
  cost: ["hargamodal", "modal", "hpp", "cost", "hargabeli", "hargapokok", "costprice"],
  unit: ["satuan", "unit", "uom"],
  sku: ["sku", "kode", "kodeproduk", "kodebarang", "kodeitem", "plu"],
  barcode: ["barcode", "kodebarcode", "ean", "upc"],
  type: ["jenis", "tipe", "type", "jenisproduk"],
  stock: ["stok", "stokawal", "stock", "qty", "jumlah", "stokawalqty"],
  reorder_level: ["stokminimum", "minimalstok", "stokmin", "minstok", "batasstok", "reorder", "reorderlevel"],
};

const TYPE_VALUES: Record<string, ImportItemRow["type"]> = {
  barang: "product",
  produk: "product",
  product: "product",
  jasa: "service",
  layanan: "service",
  service: "service",
  bahan: "ingredient",
  bahanbaku: "ingredient",
  ingredient: "ingredient",
};

const norm = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Pecah teks CSV/TSV menjadi sel (tanda kutip ganda gaya RFC 4180). */
export function parseTable(input: string): string[][] {
  const text = input.replace(/^﻿/, "").replace(/\r\n?/g, "\n");
  const delimiter = detectDelimiter(text.slice(0, text.indexOf("\n") === -1 ? undefined : text.indexOf("\n")));
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell === "") quoted = true;
    else if (ch === delimiter) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

function detectDelimiter(firstLine: string): string {
  const count = (d: string) => firstLine.split(d).length - 1;
  if (count("\t") > 0) return "\t";
  return count(";") > count(",") ? ";" : ",";
}

/**
 * Angka gaya Indonesia → string desimal untuk API ("Rp 15.000" → "15000",
 * "2,5" → "2.5"). `quantity` = titik tetap pemisah ribuan, koma selalu desimal.
 * Kembali null bila bukan angka ≥ 0 atau desimalnya terlalu banyak.
 */
export function parseIdNumber(raw: string, maxDecimals: number, quantity = false): string | null {
  let text = raw.replace(/rp\.?/i, "").replace(/[\s ]/g, "");
  if (text === "" || text.startsWith("-")) return null;
  const hasDot = text.includes(".");
  const hasComma = text.includes(",");
  if (hasDot && hasComma) {
    // Pemisah yang muncul terakhir = desimal.
    const decimalSep = text.lastIndexOf(",") > text.lastIndexOf(".") ? "," : ".";
    const thousandSep = decimalSep === "," ? "." : ",";
    text = text.split(thousandSep).join("").replace(decimalSep, ".");
  } else if (hasDot) {
    if (/^\d{1,3}(\.\d{3})+$/.test(text)) text = text.replace(/\./g, "");
  } else if (hasComma) {
    text = !quantity && /^\d{1,3}(,\d{3})+$/.test(text) ? text.replace(/,/g, "") : text.replace(",", ".");
  }
  if (!new RegExp(`^\\d+(\\.\\d{1,${maxDecimals}})?$`).test(text)) return null;
  const [whole, fraction] = text.split(".");
  const trimmedWhole = whole.replace(/^0+(?=\d)/, "");
  const trimmedFraction = fraction?.replace(/0+$/, "");
  return trimmedFraction ? `${trimmedWhole}.${trimmedFraction}` : trimmedWhole;
}

export interface ParsedImport {
  /** Baris yang bisa dikirim ke server. */
  rows: ImportItemRow[];
  /** Galat baca per nomor baris (angka salah, nama kosong, …) — tidak dikirim. */
  rowErrors: Map<number, { name: string; errors: string[] }>;
  /** Kolom yang dikenali, untuk ditampilkan ke pengguna. */
  columns: ImportField[];
  /** Judul kolom yang diabaikan. */
  ignored: string[];
}

export class ImportFormatError extends Error {}

export function parseImport(text: string): ParsedImport {
  const table = parseTable(text);
  if (table.length === 0) throw new ImportFormatError("Data kosong.");
  const header = table[0];
  const index = new Map<ImportField, number>();
  const ignored: string[] = [];
  header.forEach((title, i) => {
    const key = norm(title);
    const field = (Object.keys(ALIASES) as ImportField[]).find((f) => ALIASES[f].includes(key));
    if (field && !index.has(field)) index.set(field, i);
    else if (title.trim()) ignored.push(title.trim());
  });
  if (!index.has("name") || !index.has("price")) {
    throw new ImportFormatError(
      "Baris pertama harus berisi judul kolom, minimal “Nama” dan “Harga jual”. Unduh template untuk contoh.",
    );
  }
  if (table.length === 1) throw new ImportFormatError("Belum ada produk di bawah baris judul.");

  const rows: ImportItemRow[] = [];
  const rowErrors = new Map<number, { name: string; errors: string[] }>();
  table.slice(1).forEach((cells, i) => {
    const line = i + 2;
    const get = (field: ImportField) => {
      const at = index.get(field);
      return at === undefined ? "" : (cells[at] ?? "").trim();
    };
    const errors: string[] = [];
    const name = get("name").replace(/\s+/g, " ");
    if (!name) errors.push("Nama kosong");
    if (name.length > 150) errors.push("Nama lebih dari 150 huruf");

    const money = (field: "price" | "cost", label: string, required: boolean) => {
      const raw = get(field);
      if (!raw) {
        if (required) errors.push(`${label} kosong`);
        return undefined;
      }
      const value = parseIdNumber(raw, 2);
      if (value === null) errors.push(`${label} “${raw}” bukan angka rupiah`);
      return value ?? undefined;
    };
    const qty = (field: "stock" | "reorder_level", label: string) => {
      const raw = get(field);
      if (!raw) return undefined;
      const value = parseIdNumber(raw, 3, true);
      if (value === null) errors.push(`${label} “${raw}” bukan angka`);
      return value ?? undefined;
    };
    const text = (field: ImportField, max: number, label: string) => {
      const value = get(field);
      if (value.length > max) errors.push(`${label} lebih dari ${max} huruf`);
      return value || undefined;
    };

    const price = money("price", "Harga jual", true);
    const cost = money("cost", "Harga modal", false);
    const stock = qty("stock", "Stok awal");
    const reorder = qty("reorder_level", "Stok minimum");
    const rawType = get("type");
    const type = rawType ? TYPE_VALUES[norm(rawType)] : undefined;
    if (rawType && !type) errors.push(`Jenis “${rawType}” tidak dikenal (pakai barang, jasa, atau bahan)`);
    const row: ImportItemRow = {
      line,
      name,
      price: price ?? "0",
      ...(cost !== undefined && { cost }),
      ...(stock !== undefined && { stock }),
      ...(reorder !== undefined && { reorder_level: reorder }),
      ...(type && { type }),
    };
    const category = text("category", 100, "Kategori");
    const unit = text("unit", 10, "Satuan");
    const sku = text("sku", 60, "SKU");
    const barcode = text("barcode", 60, "Barcode");
    if (category) row.category = category;
    if (unit) row.unit = unit;
    if (sku) row.sku = sku;
    if (barcode) row.barcode = barcode;

    if (errors.length > 0) rowErrors.set(line, { name: name || "(tanpa nama)", errors });
    else rows.push(row);
  });

  return { rows, rowErrors, columns: [...index.keys()], ignored };
}

/** Isi template yang bisa dibuka Excel (titik koma + BOM UTF-8) maupun Google Sheets. */
export function importTemplate(): Blob {
  const lines = [
    IMPORT_COLUMNS.map((c) => c.header),
    ["Indomie Goreng", "Makanan", "3500", "2800", "pcs", "IMG-01", "089686010947", "barang", "48", "12"],
    ["Beras Premium", "Sembako", "15.000", "12.500", "kg", "BRS-01", "", "barang", "25,5", "5"],
    ["Cuci Setrika", "Layanan", "8000", "", "kg", "", "", "jasa", "", ""],
  ];
  const csv = lines.map((cells) => cells.map(csvCell).join(";")).join("\r\n");
  return new Blob(["﻿", csv, "\r\n"], { type: "text/csv;charset=utf-8" });
}

function csvCell(value: string) {
  return /[;"\n,]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}
