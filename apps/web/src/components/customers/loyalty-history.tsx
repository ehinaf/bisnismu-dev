"use client";

import { useState } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import type { LoyaltyPointEntry } from "@/lib/types";

const PAGE = 6;

const ENTRY_LABEL: Record<LoyaltyPointEntry["entry_type"], string> = {
  earn: "Poin diperoleh",
  redeem: "Poin ditukar",
  expired: "Poin kedaluwarsa",
  adjustment: "Penyesuaian poin",
};

const whenOf = (iso: string) =>
  new Date(iso).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export function LoyaltyHistory({ entries }: { entries: LoyaltyPointEntry[] }) {
  const [all, setAll] = useState(false);

  return (
    <section aria-labelledby="loyalty" className="overflow-hidden rounded-2xl border border-border bg-card">
      <h2 id="loyalty" className="border-b border-border px-4 py-3 text-base font-semibold">
        Riwayat poin
      </h2>
      {entries.length === 0 ? (
        <p className="px-4 py-6 text-center text-sm text-muted-foreground">Belum ada perolehan atau penukaran poin.</p>
      ) : (
        <ul className="divide-y divide-border">
          {entries.slice(0, all ? entries.length : PAGE).map((entry) => {
            // Catatan otomatis yang hanya mengulang nomor transaksi tidak ditampilkan.
            const number = entry.transaction?.transaction_number;
            const note = entry.notes && !(number && entry.notes.includes(number)) ? entry.notes : null;
            return (
              <li key={entry.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                <div className="min-w-0">
                  <p className="font-medium">{ENTRY_LABEL[entry.entry_type]}</p>
                  <p className="text-xs text-muted-foreground">
                    {whenOf(entry.created_at)}
                    {note && ` · ${note}`}
                  </p>
                  {entry.transaction && (
                    <Link
                      href={`/receipt/${entry.transaction.id}`}
                      className="block truncate text-xs text-muted-foreground hover:text-primary hover:underline"
                    >
                      {number}
                    </Link>
                  )}
                </div>
                <span
                  className={cn(
                    "shrink-0 font-semibold tabular-nums",
                    entry.points < 0 ? "text-destructive" : "text-success",
                  )}
                >
                  {entry.points > 0 ? "+" : ""}
                  {entry.points.toLocaleString("id-ID")}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {entries.length > PAGE && (
        <button
          type="button"
          aria-expanded={all}
          onClick={() => setAll((v) => !v)}
          className="w-full border-t border-border bg-muted/30 px-4 py-3 text-sm font-medium text-primary hover:underline"
        >
          {all ? "Ringkas" : `Tampilkan semua (${entries.length})`}
        </button>
      )}
    </section>
  );
}
