"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { formatCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { CheckoutQuote } from "@/lib/types";

function linesOf(quote: CheckoutQuote) {
  return [
    ...quote.discounts.map((d, i) => ({ key: `promo-${i}`, label: d.name, amount: d.amount })),
    ...(quote.voucher
      ? [{ key: "voucher", label: `Voucher ${quote.voucher.code}`, amount: quote.voucher.amount }]
      : []),
    ...(quote.loyalty_points_redeemed > 0
      ? [
          {
            key: "points",
            label: `Tukar ${quote.loyalty_points_redeemed.toLocaleString("id-ID")} poin`,
            amount: quote.loyalty_discount,
          },
        ]
      : []),
  ];
}

/**
 * Di dalam <dl> rincian total: baris "Total diskon" (selalu ada, juga saat Rp 0)
 * dan di bawahnya tiap promo, voucher, dan poin beserta nominalnya supaya kasir
 * bisa menjelaskan ke pembeli. `collapsible` = kolom keranjang (tinggi
 * terbatas): rincian lebih dari dua potongan disembunyikan sampai dibuka.
 */
export function DiscountLines({
  quote,
  collapsible = false,
}: {
  quote: CheckoutQuote;
  collapsible?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const lines = linesOf(quote);
  const hasDiscount = lines.length > 0;
  const canCollapse = collapsible && lines.length > 2;
  const title = "Total diskon";

  return (
    <>
      <div className="flex justify-between gap-3">
        <dt className="min-w-0 text-muted-foreground">
          {canCollapse ? (
            <button
              type="button"
              aria-expanded={expanded}
              onClick={() => setExpanded((v) => !v)}
              className="flex items-center gap-1 rounded text-left hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {title} ({lines.length})
              <ChevronDown
                aria-hidden
                className={cn("h-3.5 w-3.5 transition-transform", expanded && "rotate-180")}
              />
            </button>
          ) : (
            title
          )}
        </dt>
        <dd className={cn("shrink-0 tabular-nums", hasDiscount && "font-semibold text-success")}>
          {hasDiscount ? `− ${formatCurrency(quote.discount_total)}` : formatCurrency(0)}
        </dd>
      </div>
      {(!canCollapse || expanded) &&
        lines.map((line) => (
          <div key={line.key} className="flex justify-between gap-3 border-l-2 border-success/30 pl-2.5 text-xs">
            <dt className="min-w-0 break-words text-muted-foreground">{line.label}</dt>
            <dd className="shrink-0 tabular-nums text-muted-foreground">− {formatCurrency(line.amount)}</dd>
          </div>
        ))}
    </>
  );
}
