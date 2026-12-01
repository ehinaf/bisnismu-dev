"use client";

import { Panel, Empty, ShareBar } from "@/components/reports/report-panels";
import { formatCurrency } from "@/lib/format";
import { share } from "@/lib/reports";
import type { DashboardOverview } from "@/lib/types";

/** Perbandingan outlet (cakupan "Semua outlet"). */
export function OutletsPanel({
  outlets,
  onPick,
}: {
  outlets: NonNullable<DashboardOverview["outlets"]>;
  onPick: (outletId: string) => void;
}) {
  const top = Math.max(...outlets.rows.map((r) => Number(r.sales)), 0);
  const unassigned = Number(outlets.unassigned_expenses);
  return (
    <Panel title="Per outlet" hint="Ketuk outlet untuk melihat dashboard-nya">
      <ul className="-mx-2 flex flex-col">
        {outlets.rows.map((o) => (
          <li key={o.outlet_id}>
            <button
              type="button"
              onClick={() => onPick(o.outlet_id)}
              className="flex w-full flex-col gap-1.5 rounded-xl p-2 text-left hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="flex w-full items-baseline justify-between gap-3 text-sm">
                <span className="truncate font-medium">{o.name}</span>
                <span className="shrink-0 font-semibold tabular-nums">{formatCurrency(o.sales)}</span>
              </span>
              <ShareBar percent={share(o.sales, top)} className="w-full" />
              <span className="text-xs text-muted-foreground">
                {o.transaction_count} transaksi · laba kotor {formatCurrency(o.gross_profit)} · pengeluaran{" "}
                {formatCurrency(o.expenses ?? 0)} · bersih{" "}
                <span className={Number(o.net_profit) < 0 ? "text-destructive" : "text-foreground"}>
                  {formatCurrency(o.net_profit ?? 0)}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {unassigned > 0 && (
        <p className="mt-2 text-xs text-muted-foreground">
          Ditambah pengeluaran tanpa outlet aktif {formatCurrency(unassigned)} — sudah dihitung dalam laba bersih gabungan.
        </p>
      )}
    </Panel>
  );
}

/** Penjualan dan koreksi per orang. */
export function StaffPanel({ staff }: { staff: DashboardOverview["staff"] }) {
  return (
    <Panel title="Karyawan" hint="Penjualan & diskon per kasir; pembatalan & refund menurut yang melakukannya">
      {staff.length === 0 ? (
        <Empty />
      ) : (
        <div className="scrollbar-slim -mx-4 overflow-x-auto sm:-mx-5">
          <table className="w-full min-w-[34rem] text-sm">
            <thead>
              <tr className="border-y border-border bg-muted/40 text-xs text-muted-foreground">
                <th scope="col" className="px-4 py-2 text-left font-medium sm:px-5">
                  Nama
                </th>
                <th scope="col" className="px-2 py-2 text-right font-medium">
                  Penjualan
                </th>
                <th scope="col" className="px-2 py-2 text-right font-medium">
                  Diskon
                </th>
                <th scope="col" className="px-2 py-2 text-right font-medium">
                  Batal
                </th>
                <th scope="col" className="px-4 py-2 text-right font-medium sm:px-5">
                  Refund
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {staff.map((s) => (
                <tr key={s.user_id} className="align-top tabular-nums">
                  <th scope="row" className="px-4 py-2.5 text-left font-medium sm:px-5">
                    {s.name}
                  </th>
                  <td className="px-2 py-2.5 text-right">
                    <span className="block font-semibold">{formatCurrency(s.sales)}</span>
                    <span className="block text-xs text-muted-foreground">{s.transaction_count} transaksi</span>
                  </td>
                  <td className="px-2 py-2.5 text-right">
                    {Number(s.discount) > 0 ? formatCurrency(s.discount) : <span className="text-muted-foreground">—</span>}
                  </td>
                  <Correction count={s.void_count} amount={s.void_amount} />
                  <Correction count={s.refund_count} amount={s.refund_amount} last />
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

function Correction({ count, amount, last }: { count: number; amount: string; last?: boolean }) {
  return (
    <td className={last ? "px-4 py-2.5 text-right sm:px-5" : "px-2 py-2.5 text-right"}>
      {count === 0 ? (
        <span className="text-muted-foreground">—</span>
      ) : (
        <>
          <span className="block font-semibold text-destructive">{count}×</span>
          <span className="block text-xs text-muted-foreground">{formatCurrency(amount)}</span>
        </>
      )}
    </td>
  );
}
