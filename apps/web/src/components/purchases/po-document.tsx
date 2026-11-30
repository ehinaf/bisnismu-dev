import { formatCurrency } from "@/lib/format";
import { addMoney } from "@/lib/money";
import { lineName, lineTotal, lineUnit, shortDate } from "@/lib/purchases";
import { formatQuantity } from "@/lib/stock";
import { cn } from "@/lib/utils";
import type { Business, PurchaseOrderDetail } from "@/lib/types";

/** Lembar PO untuk dicetak / disimpan PDF dan dikirim ke supplier. Hitam-putih, A4. */
export function PurchaseOrderDocument({
  order,
  business,
  className,
}: {
  order: PurchaseOrderDetail;
  business: Business | null;
  className?: string;
}) {
  const supplier = order.supplier;
  return (
    <article className={cn("bg-white text-[13px] leading-relaxed text-black", className)}>
      <header className="flex items-start justify-between gap-6 border-b-2 border-black pb-4">
        <div>
          <p className="text-lg font-bold">{business?.name ?? ""}</p>
          {business?.address && <p>{business.address}</p>}
          {business?.phone && <p>Telp. {business.phone}</p>}
        </div>
        <div className="text-right">
          <p className="text-xl font-bold tracking-wide">PURCHASE ORDER</p>
          <p className="font-semibold">{order.po_number}</p>
          <p>Tanggal {shortDate(order.ordered_at ?? order.created_at)}</p>
        </div>
      </header>

      <section className="mt-4 grid grid-cols-2 gap-6">
        <div>
          <p className="text-xs font-semibold uppercase">Kepada</p>
          {supplier ? (
            <>
              <p className="font-semibold">{supplier.name}</p>
              {supplier.contact_person && <p>u.p. {supplier.contact_person}</p>}
              {supplier.address && <p>{supplier.address}</p>}
              {supplier.phone && <p>Telp. {supplier.phone}</p>}
            </>
          ) : (
            <p>—</p>
          )}
        </div>
        <div>
          <p className="text-xs font-semibold uppercase">Kirim ke</p>
          <p className="font-semibold">{order.outlet.name}</p>
          {order.due_date && <p>Jatuh tempo pembayaran: {shortDate(order.due_date.slice(0, 10))}</p>}
        </div>
      </section>

      <table className="mt-5 w-full border-collapse">
        <thead>
          <tr className="border-y border-black text-left">
            <th className="py-1.5 pr-2 font-semibold">No</th>
            <th className="py-1.5 pr-2 font-semibold">Barang</th>
            <th className="py-1.5 pr-2 text-right font-semibold">Jumlah</th>
            <th className="py-1.5 pr-2 text-right font-semibold">Harga</th>
            <th className="py-1.5 text-right font-semibold">Subtotal</th>
          </tr>
        </thead>
        <tbody>
          {order.items.map((line, i) => (
            <tr key={line.id} className="border-b border-black/30 align-top">
              <td className="py-1.5 pr-2">{i + 1}</td>
              <td className="py-1.5 pr-2">{lineName(line)}</td>
              <td className="whitespace-nowrap py-1.5 pr-2 text-right tabular-nums">
                {formatQuantity(line.quantity_ordered)} {lineUnit(line)}
              </td>
              <td className="whitespace-nowrap py-1.5 pr-2 text-right tabular-nums">{formatCurrency(line.unit_cost)}</td>
              <td className="whitespace-nowrap py-1.5 text-right tabular-nums">{formatCurrency(lineTotal(line))}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={4} className="pt-2 text-right font-semibold">
              Total
            </td>
            <td className="whitespace-nowrap pt-2 text-right font-bold tabular-nums">
              {formatCurrency(addMoney(...order.items.map(lineTotal)))}
            </td>
          </tr>
        </tfoot>
      </table>

      {order.notes && (
        <section className="mt-5">
          <p className="text-xs font-semibold uppercase">Catatan</p>
          <p className="whitespace-pre-line">{order.notes}</p>
        </section>
      )}

      <footer className="mt-12 grid grid-cols-2 gap-6 text-center">
        <div>
          <p>Dipesan oleh,</p>
          <p className="mt-14 border-t border-black pt-1">{order.creator?.name ?? business?.name ?? ""}</p>
        </div>
        <div>
          <p>Diterima supplier,</p>
          <p className="mt-14 border-t border-black pt-1">{supplier?.contact_person ?? supplier?.name ?? ""}</p>
        </div>
      </footer>
    </article>
  );
}
