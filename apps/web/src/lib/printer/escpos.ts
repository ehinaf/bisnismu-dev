import { formatCurrency } from "@/lib/format";
import { formatQuantity } from "@/lib/stock";
import type { PublicReceipt } from "@/lib/types";

/**
 * Struk sebagai perintah ESC/POS untuk printer thermal — isi & urutan sama
 * dengan ReceiptPaper (yang dicetak lewat browser / dikirim via WhatsApp).
 * Hanya ASCII: printer murah memakai code page PC437, huruf beraksen &
 * simbol diganti padanannya supaya tidak tercetak acak.
 */

export type PaperWidth = 58 | 80;

/** Jumlah huruf per baris font A: 58 mm = 32, 80 mm = 48. */
export const COLUMNS: Record<PaperWidth, number> = { 58: 32, 80: 48 };

const ESC = 0x1b;
const GS = 0x1d;
const LF = 0x0a;

const CMD = {
  init: [ESC, 0x40],
  alignLeft: [ESC, 0x61, 0],
  alignCenter: [ESC, 0x61, 1],
  boldOn: [ESC, 0x45, 1],
  boldOff: [ESC, 0x45, 0],
  /** Tinggi ganda (lebar tetap) — judul tetap muat di 58 mm. */
  doubleHeight: [GS, 0x21, 0x01],
  normalSize: [GS, 0x21, 0x00],
  /** Potong kertas sebagian setelah maju 3 baris; diabaikan printer tanpa pemotong. */
  feedAndCut: [GS, 0x56, 66, 3],
};

const REPLACEMENTS: Array<[RegExp, string]> = [
  [/[   ]/g, " "],
  [/[‘’‚′]/g, "'"],
  [/[“”„″]/g, '"'],
  [/[–—−]/g, "-"],
  [/×/g, "x"],
  [/…/g, "..."],
  [/•|·/g, "-"],
];

/** Teks aman untuk printer: tanpa aksen, hanya ASCII cetak. */
export function toPrintable(text: string): string {
  let out = text;
  for (const [pattern, value] of REPLACEMENTS) out = out.replace(pattern, value);
  return out
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^\x20-\x7e\n]/g, "?");
}

const money = (value: string) => toPrintable(formatCurrency(value));
const negate = (value: string) => (value.startsWith("-") ? value.slice(1) : `-${value}`);

/** Pecah teks menjadi baris selebar `width`, memotong di spasi bila bisa. */
export function wrap(text: string, width: number): string[] {
  const lines: string[] = [];
  for (const paragraph of toPrintable(text).split("\n")) {
    // Spasi awal = indentasi (baris jumlah, pilihan, diskon) — dipertahankan di tiap baris.
    const indent = paragraph.match(/^ */)![0].slice(0, Math.max(0, width - 1));
    const room = width - indent.length;
    let rest = paragraph.trim();
    if (rest === "") {
      lines.push("");
      continue;
    }
    while (rest.length > room) {
      const cut = rest.lastIndexOf(" ", room);
      const at = cut > 0 ? cut : room;
      lines.push(indent + rest.slice(0, at).trimEnd());
      rest = rest.slice(at).trimStart();
    }
    lines.push(indent + rest);
  }
  return lines;
}

/** "Label ........ nilai": label dibungkus bila terlalu panjang, nilai rata kanan di baris terakhir. */
export function pair(label: string, value: string, width: number): string[] {
  const right = toPrintable(value);
  const room = Math.max(1, width - right.length - 1);
  const lines = wrap(label, room);
  const last = lines.pop() ?? "";
  return [...lines, last + " ".repeat(Math.max(1, width - last.length - right.length)) + right];
}

class Builder {
  private bytes: number[] = [];
  constructor(readonly width: number) {}

  cmd(command: number[]) {
    this.bytes.push(...command);
    return this;
  }
  line(text = "") {
    for (let i = 0; i < text.length; i++) this.bytes.push(text.charCodeAt(i) & 0x7f);
    this.bytes.push(LF);
    return this;
  }
  lines(texts: string[]) {
    texts.forEach((t) => this.line(t));
    return this;
  }
  rule() {
    return this.line("-".repeat(this.width));
  }
  build() {
    return Uint8Array.from(this.bytes);
  }
}

const dateText = (iso: string) =>
  new Date(iso).toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

export function buildReceipt(receipt: PublicReceipt, paper: PaperWidth): Uint8Array {
  const width = COLUMNS[paper];
  const b = new Builder(width);
  const isRefund = receipt.transaction_type === "refund";

  b.cmd(CMD.init).cmd(CMD.alignCenter);
  b.cmd(CMD.boldOn).cmd(CMD.doubleHeight).lines(wrap(receipt.business_name, width));
  b.cmd(CMD.normalSize).cmd(CMD.boldOff);
  if (receipt.outlet.name !== receipt.business_name) b.lines(wrap(receipt.outlet.name, width));
  if (receipt.outlet.address) b.lines(wrap(receipt.outlet.address, width));
  if (receipt.outlet.phone) b.lines(wrap(receipt.outlet.phone, width));
  if (receipt.receipt_header) b.lines(wrap(receipt.receipt_header, width));

  b.cmd(CMD.alignLeft).rule();
  const status =
    receipt.status === "void"
      ? "DIBATALKAN"
      : receipt.status === "refunded"
        ? "DIREFUND"
        : receipt.status === "partially_refunded"
          ? "REFUND SEBAGIAN"
          : null;
  if (isRefund) {
    b.cmd(CMD.boldOn)
      .lines(wrap(`STRUK REFUND${receipt.reference_number ? ` untuk ${receipt.reference_number}` : ""}`, width))
      .cmd(CMD.boldOff);
  }
  if (status) b.cmd(CMD.boldOn).line(status).cmd(CMD.boldOff);
  b.lines(pair("No.", receipt.transaction_number, width));
  b.lines(pair("Tanggal", dateText(receipt.date), width));
  b.rule();

  for (const item of receipt.items) {
    b.lines(wrap(item.variant ? `${item.name} (${item.variant})` : item.name, width));
    const qty = `  ${formatQuantity(item.quantity.replace(/^-/, ""))} x ${formatCurrency(item.unit_price)}`;
    b.lines(pair(qty, money(item.subtotal), width));
    if (item.modifiers.length > 0) b.lines(wrap(`  + ${item.modifiers.join(", ")}`, width));
  }
  b.rule();

  b.lines(pair("Subtotal", money(receipt.subtotal), width));
  for (const d of receipt.discounts ?? []) b.lines(pair(`  ${d.name}`, money(negate(d.amount)), width));
  if (Number(receipt.discount_total) !== 0) {
    b.lines(pair("Total diskon", money(negate(receipt.discount_total)), width));
  }
  const extras: Array<[string, string]> = [
    ["Pajak", receipt.tax_total],
    ["Service charge", receipt.service_charge_total],
    ["Ongkir", receipt.delivery_fee],
    ["Pembulatan", receipt.rounding_adjustment],
  ];
  for (const [label, value] of extras) if (Number(value) !== 0) b.lines(pair(label, money(value), width));
  b.cmd(CMD.boldOn).cmd(CMD.doubleHeight).lines(pair("TOTAL", money(receipt.total), width));
  b.cmd(CMD.normalSize).cmd(CMD.boldOff).rule();

  for (const p of receipt.payments) b.lines(pair(p.method, money(p.amount), width));
  if (Number(receipt.change_due) > 0) b.lines(pair("Kembalian", money(receipt.change_due), width));

  b.rule().cmd(CMD.alignCenter);
  b.lines(wrap(receipt.receipt_footer || "Terima kasih atas kunjungan Anda", width));
  b.cmd(CMD.alignLeft).line().cmd(CMD.feedAndCut);
  return b.build();
}

/** Halaman uji: memastikan printer tersambung & lebar kertas benar. */
export function buildTestPage(paper: PaperWidth): Uint8Array {
  const width = COLUMNS[paper];
  const b = new Builder(width);
  b.cmd(CMD.init).cmd(CMD.alignCenter).cmd(CMD.boldOn).line("BisnisMu").cmd(CMD.boldOff);
  b.line("Tes printer berhasil");
  b.line(`Kertas ${paper} mm - ${width} huruf`);
  b.cmd(CMD.alignLeft).line("1234567890".repeat(Math.ceil(width / 10)).slice(0, width));
  b.lines(pair("Contoh harga", "Rp 15.000", width));
  b.line().cmd(CMD.feedAndCut);
  return b.build();
}
