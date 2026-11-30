"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { formatCurrency } from "@/lib/format";
import { TRANSACTION_STATUS_LABEL, TRANSACTION_STATUS_VARIANT } from "@/lib/transaction-status";
import { cn } from "@/lib/utils";
import type { CustomerPurchase } from "@/lib/types";

const PAGE = 10;

const whenOf = (iso: string) =>
  new Date(iso).toLocaleString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

/** "Cuci Setrika ×3,5, Bed Cover (Besar) ×1" — refund bernilai negatif, tanda dibuang. */
const itemsOf = (p: CustomerPurchase) =>
  p.items
    .map((i) => {
      const variant = i.variant_name_snapshot ? ` (${i.variant_name_snapshot})` : "";
      return `${i.item_name_snapshot}${variant} ×${Math.abs(Number(i.quantity)).toLocaleString("id-ID")}`;
    })
    .join(", ");

const methodsOf = (p: CustomerPurchase) =>
  [...new Set(p.payments.map((x) => (x.is_receivable ? "Kasbon" : x.channel_name_snapshot)))].join(" + ");

export function PurchaseHistory({ purchases }: { purchases: CustomerPurchase[] }) {
  const [limit, setLimit] = useState(PAGE);

  return (
    <section aria-labelledby="purchases" className="flex flex-col gap-3">
      <h2 id="purchases" className="text-base font-semibold">
        Riwayat belanja
      </h2>
      {purchases.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border px-4 py-10 text-center text-sm text-muted-foreground">
          Belum ada transaksi atas nama pelanggan ini.
        </p>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-border bg-card">
          <ul className="divide-y divide-border">
            {purchases.slice(0, limit).map((p) => {
              const refund = p.transaction_type === "refund";
              const voided = p.status === "void";
              return (
                <li key={p.id}>
                  <Link
                    href={`/receipt/${p.id}`}
                    className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{itemsOf(p) || p.transaction_number}</span>
                      <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                        {[whenOf(p.completed_at ?? p.created_at), p.outlet.name, methodsOf(p)]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-1">
                      <span
                        className={cn(
                          "text-sm font-semibold tabular-nums",
                          voided && "text-muted-foreground line-through",
                        )}
                      >
                        {formatCurrency(p.total)}
                      </span>
                      {refund ? (
                        <Badge variant="info">Refund</Badge>
                      ) : (
                        p.status !== "completed" && (
                          <Badge variant={TRANSACTION_STATUS_VARIANT[p.status] ?? "muted"}>
                            {TRANSACTION_STATUS_LABEL[p.status] ?? p.status}
                          </Badge>
                        )
                      )}
                    </span>
                    <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-muted-foreground" />
                  </Link>
                </li>
              );
            })}
          </ul>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-muted/30 px-4 py-3 text-sm text-muted-foreground">
            <span>
              {Math.min(limit, purchases.length)} dari {purchases.length}
              {/* Server membatasi 100 transaksi terbaru. */}
              {purchases.length >= 100 ? " transaksi terbaru" : " transaksi"}
            </span>
            {limit < purchases.length && (
              <button
                type="button"
                onClick={() => setLimit((n) => n + PAGE)}
                className="font-medium text-primary hover:underline"
              >
                Tampilkan lebih banyak
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
