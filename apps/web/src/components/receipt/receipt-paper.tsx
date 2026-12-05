import { Skeleton, SkeletonRegion } from "@/components/ui/skeleton";
import { formatCurrency } from "@/lib/format";
import { formatQuantity } from "@/lib/stock";
import { cn } from "@/lib/utils";
import type { PublicReceipt } from "@/lib/types";

function negate(value: string): string {
  return value.startsWith("-") ? value.slice(1) : `-${value}`;
}

// Kertas struk — dipakai struk publik (/r/:token) dan struk cetak di aplikasi,
// jadi yang dicetak kasir sama persis dengan yang diterima pembeli via WhatsApp.
export function ReceiptPaper({ receipt, className }: { receipt: PublicReceipt; className?: string }) {
  const isRefund = receipt.transaction_type === "refund";
  const rows: Array<[string, string]> = [
    ...(Number(receipt.tax_total) !== 0 ? [["Pajak", receipt.tax_total] as [string, string]] : []),
    ...(Number(receipt.service_charge_total) !== 0 ? [["Service charge", receipt.service_charge_total] as [string, string]] : []),
    ...(Number(receipt.delivery_fee) !== 0 ? [["Ongkir", receipt.delivery_fee] as [string, string]] : []),
    ...(Number(receipt.rounding_adjustment) !== 0 ? [["Pembulatan", receipt.rounding_adjustment] as [string, string]] : []),
  ];

  return (
    <article
      className={cn(
        "rounded-lg border border-border bg-card p-5 text-sm print:rounded-none print:border-0 print:p-0",
        className,
      )}
    >
      <header className="flex flex-col items-center gap-0.5 border-b border-dashed border-border pb-3 text-center">
        <h1 className="text-base font-semibold">{receipt.business_name}</h1>
        {/* Outlet pertama dinamai sama dengan usaha saat daftar — jangan tampil dua kali. */}
        {receipt.outlet.name !== receipt.business_name && (
          <p className="text-xs text-muted-foreground">{receipt.outlet.name}</p>
        )}
        {receipt.outlet.address && <p className="text-xs text-muted-foreground">{receipt.outlet.address}</p>}
        {receipt.outlet.phone && <p className="text-xs text-muted-foreground">{receipt.outlet.phone}</p>}
        {receipt.receipt_header && <p className="mt-1 whitespace-pre-line text-xs">{receipt.receipt_header}</p>}
      </header>

      <div className="flex flex-col gap-0.5 border-b border-dashed border-border py-3 text-xs">
        {isRefund && <p className="font-semibold">STRUK REFUND{receipt.reference_number && ` · untuk ${receipt.reference_number}`}</p>}
        {receipt.status === "void" && <p className="font-semibold text-destructive">DIBATALKAN</p>}
        {receipt.status === "refunded" && <p className="font-semibold">DIREFUND</p>}
        {receipt.status === "partially_refunded" && <p className="font-semibold">REFUND SEBAGIAN</p>}
        <div className="flex justify-between gap-2">
          <span className="text-muted-foreground">No.</span>
          <span className="break-all text-right">{receipt.transaction_number}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span className="text-muted-foreground">Tanggal</span>
          <span className="text-right">
            {new Date(receipt.date).toLocaleString("id-ID", {
              day: "2-digit",
              month: "short",
              year: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            })}
          </span>
        </div>
      </div>

      <ul className="flex flex-col gap-2 border-b border-dashed border-border py-3">
        {receipt.items.map((item, i) => (
          <li key={i}>
            <div className="flex justify-between gap-2">
              <span className="min-w-0 break-words">
                {item.name}
                {item.variant && ` (${item.variant})`}
              </span>
              <span className="shrink-0 tabular-nums">{formatCurrency(item.subtotal)}</span>
            </div>
            <p className="text-xs text-muted-foreground">
              {formatQuantity(item.quantity.replace(/^-/, ""))} × {formatCurrency(item.unit_price)}
              {item.modifiers.length > 0 && ` · ${item.modifiers.join(", ")}`}
            </p>
          </li>
        ))}
      </ul>

      <dl className="flex flex-col gap-1 border-b border-dashed border-border py-3">
        <div className="flex justify-between text-muted-foreground">
          <dt>Subtotal</dt>
          <dd className="tabular-nums">{formatCurrency(receipt.subtotal)}</dd>
        </div>
        {/* Diskon tampil sebagai potongan (tanda dibalik; di struk refund nilainya sudah negatif). */}
        {receipt.discounts?.map((d, i) => (
          <div key={i} className="flex justify-between gap-3 pl-3 text-xs text-muted-foreground">
            <dt className="min-w-0 break-words">{d.name}</dt>
            <dd className="shrink-0 tabular-nums">{formatCurrency(negate(d.amount))}</dd>
          </div>
        ))}
        {Number(receipt.discount_total) !== 0 && (
          <div className="flex justify-between font-medium">
            <dt>Total diskon</dt>
            <dd className="tabular-nums">{formatCurrency(negate(receipt.discount_total))}</dd>
          </div>
        )}
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between text-muted-foreground">
            <dt>{label}</dt>
            <dd className="tabular-nums">{formatCurrency(value)}</dd>
          </div>
        ))}
        <div className="flex justify-between text-base font-semibold">
          <dt>Total</dt>
          <dd className="tabular-nums">{formatCurrency(receipt.total)}</dd>
        </div>
      </dl>

      <dl className="flex flex-col gap-1 py-3">
        {receipt.payments.map((p, i) => (
          <div key={i} className="flex justify-between">
            <dt className="min-w-0 break-words text-muted-foreground">{p.method}</dt>
            <dd className="shrink-0 tabular-nums">{formatCurrency(p.amount)}</dd>
          </div>
        ))}
        {Number(receipt.change_due) > 0 && (
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Kembalian</dt>
            <dd className="tabular-nums">{formatCurrency(receipt.change_due)}</dd>
          </div>
        )}
      </dl>

      <footer className="border-t border-dashed border-border pt-3 text-center text-xs text-muted-foreground">
        {receipt.receipt_footer ? (
          <p className="whitespace-pre-line">{receipt.receipt_footer}</p>
        ) : (
          <p>Terima kasih atas kunjungan Anda</p>
        )}
      </footer>
    </article>
  );
}

/** Placeholder struk selama data transaksi dimuat — ukuran & padding sama dengan kertasnya. */
export function ReceiptPaperSkeleton({ className }: { className?: string }) {
  return (
    <SkeletonRegion label="Memuat struk" className={cn("rounded-lg border border-border bg-card p-5", className)}>
      <div className="flex flex-col items-center gap-2">
        <Skeleton className="h-4 w-36" />
        <Skeleton className="h-3 w-48" />
        <Skeleton className="h-3 w-28" />
      </div>
      <div className="my-4 border-t border-dashed border-border" />
      <div className="flex flex-col gap-3">
        {["w-2/5", "w-1/2", "w-1/3", "w-2/5"].map((w, i) => (
          <div key={i} className="flex items-start justify-between gap-4">
            <div className="flex flex-1 flex-col gap-1.5">
              <Skeleton className={cn("h-3.5", w)} />
              <Skeleton className="h-3 w-16" />
            </div>
            <Skeleton className="h-3.5 w-16" />
          </div>
        ))}
      </div>
      <div className="my-4 border-t border-dashed border-border" />
      <div className="flex flex-col gap-2">
        <div className="flex justify-between"><Skeleton className="h-3 w-16" /><Skeleton className="h-3 w-20" /></div>
        <div className="flex justify-between"><Skeleton className="h-4 w-14" /><Skeleton className="h-4 w-24" /></div>
      </div>
    </SkeletonRegion>
  );
}
