import { formatCurrency } from "@/lib/format";
import { itemOptionsLabel } from "@/lib/held-orders";
import { addMoney } from "@/lib/money";
import { fullScheduleLabel } from "@/lib/preorders";
import { formatQuantity } from "@/lib/stock";
import { cn } from "@/lib/utils";
import type { Business, PreorderDetail } from "@/lib/types";

export type PreorderDocumentKind = "invoice" | "quotation";

const shortDate = (iso: string) => new Date(iso).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" });

/**
 * Invoice / penawaran harga pesanan untuk dicetak atau disimpan PDF lalu dikirim
 * ke pelanggan. Hitam-putih, A4. Penawaran tanpa rincian pembayaran.
 */
export function PreorderDocument({
  order,
  business,
  kind,
  footer,
  className,
}: {
  order: PreorderDetail;
  business: Business | null;
  kind: PreorderDocumentKind;
  /** Teks kaki struk usaha (rekening, ucapan) — dipakai juga di sini. */
  footer?: string | null;
  className?: string;
}) {
  const invoice = kind === "invoice";
  const deposits = order.payments.filter((p) => p.is_deposit);
  const settled = order.status !== "open" && order.status !== "void";
  const taxes = addMoney(order.tax_total, order.service_charge_total);
  const summary: Array<[string, string, boolean?]> = [["Subtotal", formatCurrency(order.subtotal)]];
  if (Number(order.discount_total) > 0) summary.push(["Diskon", `− ${formatCurrency(order.discount_total)}`]);
  if (taxes > 0) summary.push(["Pajak & biaya", formatCurrency(taxes)]);
  if (Number(order.delivery_fee) > 0) summary.push(["Ongkos kirim", formatCurrency(order.delivery_fee)]);
  if (Number(order.rounding_adjustment) !== 0) summary.push(["Pembulatan", formatCurrency(order.rounding_adjustment)]);
  summary.push(["Total", formatCurrency(order.total), true]);
  if (invoice) {
    for (const d of deposits) summary.push([`DP ${shortDate(d.paid_at)} (${d.channel_name_snapshot})`, `− ${formatCurrency(d.amount)}`]);
    summary.push([settled ? "Status" : "Sisa tagihan", settled ? "LUNAS" : formatCurrency(order.amount_due), true]);
  }

  return (
    <article className={cn("bg-white text-[13px] leading-relaxed text-black", className)}>
      <header className="flex items-start justify-between gap-6 border-b-2 border-black pb-4">
        <div>
          <p className="text-lg font-bold">{business?.name ?? ""}</p>
          {(business?.address ?? order.outlet.address) && <p>{business?.address ?? order.outlet.address}</p>}
          {(business?.phone ?? order.outlet.phone) && <p>Telp. {business?.phone ?? order.outlet.phone}</p>}
        </div>
        <div className="text-right">
          <p className="text-xl font-bold tracking-wide">{invoice ? "INVOICE" : "PENAWARAN HARGA"}</p>
          <p className="font-semibold">{order.transaction_number}</p>
          <p>Tanggal {shortDate(new Date().toISOString())}</p>
        </div>
      </header>

      <section className="mt-4 grid grid-cols-2 gap-6">
        <div>
          <p className="text-xs font-semibold uppercase">Kepada</p>
          <p className="font-semibold">{order.customer?.name ?? "—"}</p>
          {order.customer?.phone && <p>Telp. {order.customer.phone}</p>}
          {order.customer?.address && order.customer.address !== order.delivery_address && <p>{order.customer.address}</p>}
        </div>
        <div>
          <p className="text-xs font-semibold uppercase">{order.order_type === "delivery" ? "Dikirim" : "Diambil"}</p>
          <p className="font-semibold">{fullScheduleLabel(order.scheduled_at)}</p>
          <p className="whitespace-pre-line">{order.order_type === "delivery" ? order.delivery_address : `Di ${order.outlet.name}`}</p>
        </div>
      </section>

      <table className="mt-5 w-full border-collapse">
        <thead>
          <tr className="border-y border-black text-left">
            <th className="py-1.5 pr-2 font-semibold">No</th>
            <th className="py-1.5 pr-2 font-semibold">Menu</th>
            <th className="py-1.5 pr-2 text-right font-semibold">Jumlah</th>
            <th className="py-1.5 pr-2 text-right font-semibold">Harga</th>
            <th className="py-1.5 text-right font-semibold">Subtotal</th>
          </tr>
        </thead>
        <tbody>
          {order.items.map((item, i) => {
            const options = itemOptionsLabel(item);
            return (
              <tr key={item.id} className="border-b border-black/30 align-top">
                <td className="py-1.5 pr-2">{i + 1}</td>
                <td className="py-1.5 pr-2">
                  {item.item_name_snapshot}
                  {options && <span className="block text-xs">{options}</span>}
                </td>
                <td className="whitespace-nowrap py-1.5 pr-2 text-right tabular-nums">
                  {formatQuantity(item.quantity)}
                  {item.item?.unit?.symbol ? ` ${item.item.unit.symbol}` : ""}
                </td>
                <td className="whitespace-nowrap py-1.5 pr-2 text-right tabular-nums">{formatCurrency(item.unit_price)}</td>
                <td className="whitespace-nowrap py-1.5 text-right tabular-nums">{formatCurrency(item.subtotal)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <div className="mt-3 flex justify-end">
        <dl className="w-80">
          {summary.map(([label, value, strong]) => (
            <div key={label} className={cn("flex justify-between gap-4 py-0.5", strong && "border-t border-black pt-1 font-bold")}>
              <dt>{label}</dt>
              <dd className="whitespace-nowrap tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      </div>

      {order.notes && (
        <section className="mt-5">
          <p className="text-xs font-semibold uppercase">Catatan</p>
          <p className="whitespace-pre-line">{order.notes}</p>
        </section>
      )}

      <section className="mt-5 text-xs">
        {invoice ? (
          !settled && <p>Sisa tagihan dibayar paling lambat saat pesanan diserahkan.</p>
        ) : (
          <p>Harga berlaku 7 hari sejak tanggal penawaran. Pesanan dikunci setelah DP diterima.</p>
        )}
        {footer && <p className="mt-1 whitespace-pre-line">{footer}</p>}
      </section>

      <footer className="mt-12 grid grid-cols-2 gap-6 text-center">
        <div>
          <p>Hormat kami,</p>
          <p className="mt-14 border-t border-black pt-1">{business?.name ?? ""}</p>
        </div>
        <div>
          <p>Pemesan,</p>
          <p className="mt-14 border-t border-black pt-1">{order.customer?.name ?? ""}</p>
        </div>
      </footer>
    </article>
  );
}
