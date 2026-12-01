import { CircleCheck, LoaderCircle } from "lucide-react";
import { formatCurrency } from "@/lib/format";
import { decimal } from "@/lib/money";

/**
 * Status penyimpanan di dalam dialog Bayar: "saving" selama menunggu server,
 * "saved" sampai halaman struk terbuka. Angkanya disalin sebelum keranjang
 * dikosongkan — dialog tidak pernah tampil kosong.
 */
export type CheckoutState =
  | { status: "saving"; total: string | null }
  | { status: "saved"; total: string; change: string };

export function CheckoutProgress({ state }: { state: CheckoutState }) {
  const saved = state.status === "saved";
  const hasChange = state.status === "saved" && decimal(state.change).greaterThan(0);

  return (
    <div role="status" className="flex min-h-80 flex-col items-center justify-center gap-5 p-6 text-center md:h-full">
      <span
        className={
          saved
            ? "flex h-20 w-20 items-center justify-center rounded-full bg-success/10 text-success"
            : "flex h-20 w-20 items-center justify-center rounded-full bg-primary/10 text-primary"
        }
      >
        {saved ? (
          <CircleCheck aria-hidden className="h-10 w-10" />
        ) : (
          <LoaderCircle aria-hidden className="h-10 w-10 animate-spin motion-reduce:animate-none" />
        )}
      </span>

      <div>
        <p className="text-lg font-semibold">{saved ? "Transaksi tersimpan" : "Menyimpan transaksi…"}</p>
        <p className="mt-1 text-sm text-muted-foreground">
          {saved ? "Membuka struk…" : "Mohon tunggu, jangan muat ulang halaman."}
        </p>
      </div>

      {state.total !== null && (
        <dl className="w-full max-w-xs divide-y divide-border rounded-2xl border border-border text-left">
          <div className="flex items-baseline justify-between gap-3 px-4 py-3">
            <dt className="text-sm text-muted-foreground">Total tagihan</dt>
            <dd className="text-lg font-bold tabular-nums">{formatCurrency(state.total)}</dd>
          </div>
          {state.status === "saved" && hasChange && (
            <div className="flex items-baseline justify-between gap-3 px-4 py-3">
              <dt className="text-sm font-semibold text-success">Kembalian</dt>
              <dd className="text-2xl font-bold tabular-nums text-success">{formatCurrency(state.change)}</dd>
            </div>
          )}
        </dl>
      )}
    </div>
  );
}
