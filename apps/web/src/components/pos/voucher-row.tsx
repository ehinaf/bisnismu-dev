import { ChevronRight, CircleAlert, CircleCheck, Loader2, Ticket, X } from "lucide-react";
import { Tooltip } from "@/components/ui/tooltip";
import { Kbd } from "@/components/ui/kbd";
import { formatCurrency } from "@/lib/format";
import type { VoucherState } from "@/lib/promotions";
import { cn } from "@/lib/utils";

/**
 * Baris voucher di keranjang & panel bayar: belum ada / dicek / berlaku /
 * ditolak (dengan alasan), plus tombol lepas tanpa membuka modal.
 */
export function VoucherRow({
  code,
  state,
  shortcut,
  onOpen,
  onRemove,
}: {
  code: string | null;
  state: VoucherState;
  shortcut?: string;
  onOpen: () => void;
  onRemove: () => void;
}) {
  const rejected = state.kind === "rejected";
  const Icon =
    state.kind === "checking"
      ? Loader2
      : rejected
        ? CircleAlert
        : state.kind === "applied"
          ? CircleCheck
          : Ticket;
  const detail =
    state.kind === "applied"
      ? `Hemat ${formatCurrency(state.amount)}`
      : state.kind === "checking"
        ? "Mengecek…"
        : state.kind === "rejected"
          ? state.message
          : null;

  return (
    <div
      aria-live="polite"
      className={cn(
        "flex shrink-0 items-stretch rounded-xl border transition-colors",
        !code
          ? "border-dashed border-border text-muted-foreground hover:border-primary/40 hover:text-primary"
          : rejected
            ? "border-destructive/30 bg-destructive/10 text-destructive"
            : state.kind === "applied"
              ? "border-success/30 bg-success/10 text-success"
              : "border-border bg-muted/50 text-foreground",
      )}
    >
      <button
        type="button"
        onClick={onOpen}
        className="flex min-h-10 min-w-0 flex-1 items-center gap-2.5 rounded-xl px-3 py-1.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Icon
          aria-hidden
          className={cn("h-4 w-4 shrink-0", state.kind === "checking" && "animate-spin")}
        />
        <span className="min-w-0 flex-1 leading-snug">
          <span className="block truncate text-sm font-medium">
            {!code ? "Punya kode voucher?" : rejected ? `${code} tidak bisa dipakai` : `Voucher ${code}`}
          </span>
          {detail && (
            <span className={cn("block text-xs", rejected ? "line-clamp-2" : "truncate")}>
              {detail}
            </span>
          )}
        </span>
        {!code && (
          <span className="flex shrink-0 items-center gap-1 text-xs font-semibold">
            Pakai
            {shortcut ? (
              <Kbd className="hidden lg:inline-flex">{shortcut}</Kbd>
            ) : (
              <ChevronRight aria-hidden className="h-3.5 w-3.5" />
            )}
          </span>
        )}
      </button>
      {code && (
        <Tooltip content="Lepas voucher" className="flex shrink-0">
          <button
            type="button"
            onClick={onRemove}
            aria-label="Lepas voucher"
            className="flex w-10 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-card hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="h-4 w-4" />
          </button>
        </Tooltip>
      )}
    </div>
  );
}
