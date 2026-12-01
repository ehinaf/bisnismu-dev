"use client";

import { Panel, PanelLink } from "@/components/reports/report-panels";
import { Badge } from "@/components/ui/badge";
import { formatCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { DashboardAttention } from "@/lib/types";

const when = (iso: string) =>
  new Date(iso).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

function Difference({ value }: { value: string }) {
  const amount = Number(value);
  if (amount === 0) return <span className="text-success">Pas</span>;
  return (
    <span className="text-destructive">
      {amount < 0 ? "Kurang" : "Lebih"} {formatCurrency(Math.abs(amount))}
    </span>
  );
}

export function DrawersPanel({ drawers }: { drawers: DashboardAttention["drawers"] }) {
  return (
    <Panel title="Kas & shift" action={<PanelLink href="/cashdrawer">Buka Kas & Laci</PanelLink>}>
      <ul className="flex flex-col divide-y divide-border">
        {drawers.map((d) => (
          <li key={d.outlet_id} className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-sm font-medium">{d.outlet_name}</span>
              <Badge variant={!d.open ? "muted" : d.open.stale ? "warning" : "success"}>
                {!d.open ? "Tutup" : d.open.stale ? "Belum ditutup" : "Buka"}
              </Badge>
            </div>
            {d.open ? (
              <>
                <p className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="text-muted-foreground">Seharusnya di laci</span>
                  <span className="font-semibold tabular-nums">{formatCurrency(d.open.expected_balance)}</span>
                </p>
                <p className={cn("text-xs", d.open.stale ? "text-warning" : "text-muted-foreground")}>
                  {d.open.opened_by ?? "—"} sejak {when(d.open.opened_at)} · {d.open.sale_count} penjualan{" "}
                  {formatCurrency(d.open.sales_total)}
                </p>
              </>
            ) : null}
            {d.last_closed ? (
              <p className="text-xs text-muted-foreground">
                Shift terakhir ditutup {when(d.last_closed.closed_at)}
                {d.last_closed.closed_by && ` oleh ${d.last_closed.closed_by}`}
                {d.last_closed.difference !== null && (
                  <>
                    {" · "}
                    <Difference value={d.last_closed.difference} />
                  </>
                )}
              </p>
            ) : (
              !d.open && <p className="text-xs text-muted-foreground">Belum pernah ada shift.</p>
            )}
          </li>
        ))}
      </ul>
    </Panel>
  );
}
