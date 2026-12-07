import { assetUrl } from "@/lib/api-client";
import { formatCurrency, formatPercent } from "@/lib/format";
import { invoiceDate } from "@/lib/invoices";
import { addMoney } from "@/lib/money";
import { formatQuantity } from "@/lib/stock";
import { cn } from "@/lib/utils";
import type { Business, InvoiceDetail, InvoiceSection } from "@/lib/types";

/**
 * Faktur A4 untuk dicetak / disimpan PDF lalu dikirim ke pelanggan. Aksen memakai
 * warna tema usaha (--primary), teks & garis abu-abu tetap terbaca bila dicetak
 * hitam-putih. Lebih dari satu transaksi = satu bagian bersubtotal per transaksi.
 */
export function InvoiceDocument({
  invoice,
  business,
  logoUrl,
  footer,
  className,
}: {
  invoice: InvoiceDetail;
  business: Business | null;
  logoUrl?: string | null;
  /** Teks kaki struk usaha (rekening, ucapan) — dipakai juga di faktur. */
  footer?: string | null;
  className?: string;
}) {
  const grouped = invoice.sections.length > 1 || invoice.sections.some((s) => s.label);
  const t = invoice.totals;
  const paid = Number(t.amount_paid);
  const due = Number(t.amount_due);
  const cancelled = invoice.status === "cancelled";
  const logo = assetUrl(logoUrl);
  const address = business?.address ?? invoice.outlet.address;
  const phone = business?.phone ?? invoice.outlet.phone;

  const summary: Array<[string, string]> = [["Subtotal", formatCurrency(t.subtotal)]];
  if (Number(t.discount_total) > 0) summary.push(["Diskon", `− ${formatCurrency(t.discount_total)}`]);
  if (Number(t.tax_total) > 0) summary.push(["Pajak", formatCurrency(t.tax_total)]);
  if (Number(t.service_charge_total) > 0) summary.push(["Biaya layanan", formatCurrency(t.service_charge_total)]);
  if (Number(t.delivery_fee) > 0) summary.push(["Ongkos kirim", formatCurrency(t.delivery_fee)]);
  if (Number(t.rounding_adjustment) !== 0) summary.push(["Pembulatan", formatCurrency(t.rounding_adjustment)]);

  return (
    <article
      className={cn(
        "relative bg-white text-[13px] leading-relaxed text-neutral-900 print:text-[12px] [-webkit-print-color-adjust:exact] [print-color-adjust:exact]",
        className,
      )}
    >
      {cancelled && (
        <p
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-1/3 -rotate-12 select-none text-center text-7xl font-black tracking-widest text-red-600/15"
        >
          DIBATALKAN
        </p>
      )}

      {/* Kop: identitas usaha kiri, judul dokumen kanan */}
      <header className="flex items-start justify-between gap-8">
        <div className="flex min-w-0 items-start gap-4">
          {logo && (
            // eslint-disable-next-line @next/next/no-img-element -- berkas unggahan API, bukan aset build
            <img src={logo} alt="" className="h-16 w-16 shrink-0 object-contain" />
          )}
          <div className="min-w-0">
            <p className="text-xl font-bold leading-tight text-neutral-900">{business?.name ?? ""}</p>
            {address && <p className="mt-1 whitespace-pre-line text-neutral-600">{address}</p>}
            <p className="text-neutral-600">{[phone && `Telp. ${phone}`, business?.email].filter(Boolean).join(" · ")}</p>
          </div>
        </div>
        <p className="shrink-0 text-4xl font-extrabold uppercase leading-none tracking-wide text-primary">Faktur</p>
      </header>

      <div className="mt-4 h-1 rounded-full bg-primary" />

      {/* Penerima & data faktur */}
      <section className="mt-4 grid grid-cols-[minmax(0,1fr)_auto] gap-8">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wider text-primary">Faktur kepada</p>
          <p className="mt-1 text-base font-semibold">{invoice.bill_to_name}</p>
          {invoice.bill_to_address && <p className="whitespace-pre-line text-neutral-600">{invoice.bill_to_address}</p>}
          {invoice.customer?.phone && <p className="text-neutral-600">Telp. {invoice.customer.phone}</p>}
        </div>
        <dl className="grid grid-cols-[auto_auto] content-start gap-x-6 gap-y-0.5 text-right">
          <dt className="text-neutral-500">No. faktur</dt>
          <dd className="font-semibold">{invoice.invoice_number}</dd>
          <dt className="text-neutral-500">Tanggal</dt>
          <dd>{invoiceDate(invoice.issue_date)}</dd>
          {invoice.due_date && (
            <>
              <dt className="text-neutral-500">Jatuh tempo</dt>
              <dd className="font-semibold">{invoiceDate(invoice.due_date)}</dd>
            </>
          )}
        </dl>
      </section>

      {/* Rincian: satu bagian per transaksi */}
      <div className="mt-5 flex flex-col gap-4">
        {invoice.sections.map((section, index) => (
          <SectionTable key={section.id} section={section} index={index} grouped={grouped} />
        ))}
      </div>

      {/* Catatan (kiri) & ringkasan (kanan) berdampingan supaya muat satu halaman */}
      <section className="mt-5 grid break-inside-avoid grid-cols-[minmax(0,1fr)_18rem] items-start gap-8">
        <div className="min-w-0">
          {(invoice.notes || footer) && (
            <>
              <p className="text-xs font-semibold uppercase tracking-wider text-primary">Catatan</p>
              {invoice.notes && <p className="whitespace-pre-line">{invoice.notes}</p>}
              {footer && <p className="mt-1 whitespace-pre-line text-neutral-600">{footer}</p>}
            </>
          )}
        </div>
        <dl>
          {summary.map(([label, value]) => (
            <div key={label} className="flex justify-between gap-4 py-0.5">
              <dt className="text-neutral-600">{label}</dt>
              <dd className="whitespace-nowrap tabular-nums">{value}</dd>
            </div>
          ))}
          <div className="mt-1.5 flex items-center justify-between gap-4 rounded-lg bg-primary px-3 py-2 text-base font-bold text-primary-foreground">
            <dt>Total</dt>
            <dd className="whitespace-nowrap tabular-nums">{formatCurrency(t.total)}</dd>
          </div>
          {!cancelled && paid > 0 && due > 0 && (
            <>
              <div className="mt-1.5 flex justify-between gap-4 py-0.5">
                <dt className="text-neutral-600">Sudah dibayar</dt>
                <dd className="whitespace-nowrap tabular-nums">− {formatCurrency(t.amount_paid)}</dd>
              </div>
              <div className="flex justify-between gap-4 border-t border-neutral-300 pt-1 font-bold">
                <dt>Sisa tagihan</dt>
                <dd className="whitespace-nowrap tabular-nums">{formatCurrency(t.amount_due)}</dd>
              </div>
            </>
          )}
          {!cancelled && due <= 0 && (
            <p className="mt-1.5 text-right text-sm font-bold uppercase tracking-widest text-green-700">Lunas</p>
          )}
        </dl>
      </section>

      <footer className="mt-8 grid break-inside-avoid grid-cols-2 gap-16 text-center print:mt-5">
        <div>
          <p className="font-semibold">Hormat kami,</p>
          <p className="mt-14 border-t border-neutral-400 pt-1 print:mt-10">{business?.name ?? ""}</p>
        </div>
        <div>
          <p className="font-semibold">Tanda terima,</p>
          <p className="mt-14 border-t border-neutral-400 pt-1 print:mt-10">{invoice.bill_to_name}</p>
        </div>
      </footer>
    </article>
  );
}

function SectionTable({ section, index, grouped }: { section: InvoiceSection; index: number; grouped: boolean }) {
  const tx = section.transaction;
  const extras: Array<[string, string]> = [];
  if (Number(tx.discount_total) > 0) extras.push(["Diskon", `− ${formatCurrency(tx.discount_total)}`]);
  for (const tax of tx.taxes) {
    const rate = tax.rate_snapshot ? ` ${formatPercent(tax.rate_snapshot)}` : "";
    extras.push([`${tax.tax_name_snapshot ?? "Pajak"}${rate}`, formatCurrency(tax.amount)]);
  }
  // Pajak lama tanpa rincian per jenis: tampilkan totalnya saja.
  if (tx.taxes.length === 0 && Number(addMoney(tx.tax_total, tx.service_charge_total)) > 0) {
    extras.push(["Pajak & biaya", formatCurrency(addMoney(tx.tax_total, tx.service_charge_total))]);
  }
  if (Number(tx.delivery_fee) > 0) extras.push(["Ongkos kirim", formatCurrency(tx.delivery_fee)]);
  if (Number(tx.rounding_adjustment) !== 0) extras.push(["Pembulatan", formatCurrency(tx.rounding_adjustment)]);
  const showTotal = grouped || extras.length > 0;

  return (
    <section className="break-inside-avoid">
      {grouped && (
        <div className="mb-1.5 flex items-baseline justify-between gap-4">
          <h3 className="flex items-center gap-2 text-sm font-bold text-neutral-900">
            <span aria-hidden className="h-0 w-0 border-y-[5px] border-l-[8px] border-y-transparent border-l-primary" />
            {section.label || `Bagian ${index + 1}`}
          </h3>
          <span className="shrink-0 text-xs text-neutral-500">{invoiceDate(tx.completed_at ?? tx.created_at, "short")}</span>
        </div>
      )}
      <table className="w-full border-collapse">
        <thead>
          <tr className="text-left text-primary-foreground [&>th]:bg-primary [&>th]:py-1.5 [&>th]:font-semibold">
            <th className="rounded-l-lg pl-3 pr-2">Deskripsi</th>
            <th className="w-32 px-2 text-right">Harga</th>
            <th className="w-20 px-2 text-right">Jumlah</th>
            <th className="w-36 rounded-r-lg pl-2 pr-3 text-right">Total</th>
          </tr>
        </thead>
        <tbody>
          {tx.items.map((item) => {
            const options = [item.variant_name_snapshot, item.modifiers.map((m) => m.modifier_name_snapshot).join(", ")]
              .filter(Boolean)
              .join(" · ");
            return (
              <tr key={item.id} className="border-b border-neutral-200 align-top">
                <td className="py-1.5 pl-3 pr-2 print:py-1">
                  {item.item_name_snapshot}
                  {options && <span className="block text-xs text-neutral-500">{options}</span>}
                  {item.notes && <span className="block text-xs italic text-neutral-500">{item.notes}</span>}
                  {Number(item.line_discount) > 0 && (
                    <span className="block text-xs text-neutral-500">Diskon − {formatCurrency(item.line_discount)}</span>
                  )}
                </td>
                <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums print:py-1">{formatCurrency(item.unit_price)}</td>
                <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums print:py-1">
                  {formatQuantity(item.quantity)}
                  {item.item?.unit?.symbol ? ` ${item.item.unit.symbol}` : ""}
                </td>
                <td className="whitespace-nowrap py-1.5 pl-2 pr-3 text-right tabular-nums print:py-1">{formatCurrency(item.subtotal)}</td>
              </tr>
            );
          })}
          {extras.map(([label, value]) => (
            <tr key={label} className="text-neutral-600">
              <td colSpan={3} className="py-1 pl-3 pr-2 text-right">
                {label}
              </td>
              <td className="whitespace-nowrap py-1 pl-2 pr-3 text-right tabular-nums">{value}</td>
            </tr>
          ))}
          {showTotal && (
            <tr className="border-b border-neutral-300 font-bold">
              <td colSpan={3} className="py-1.5 pl-3 pr-2 text-right">
                {grouped ? "Total bagian" : "Total"}
              </td>
              <td className="whitespace-nowrap py-1.5 pl-2 pr-3 text-right tabular-nums print:py-1">{formatCurrency(tx.total)}</td>
            </tr>
          )}
        </tbody>
      </table>
    </section>
  );
}
