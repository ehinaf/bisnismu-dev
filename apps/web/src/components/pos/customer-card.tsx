"use client";

import { ChevronRight, Star, User, UserPlus, Users, X } from "lucide-react";
import { initials } from "@/components/shell/sidebar";
import { useCartStore } from "@/lib/stores/cart-store";
import { useBusinessSettings } from "@/lib/stores/settings-store";
import { cn } from "@/lib/utils";
import { Tooltip } from "@/components/ui/tooltip";

/**
 * Kartu "Pelanggan" di kolom kanan kasir (ala contoh: kartu pelanggan di atas
 * nota). Belum dipilih → baris "Pelanggan umum" untuk memilih; sudah dipilih →
 * avatar, nama, HP, poin, tombol lepas. "+ Baru" langsung membuka formulir
 * pelanggan baru; Meja/Order (bila fitur meja aktif) ada di sampingnya.
 */
export function CustomerCard({
  onPick,
  onCreate,
  onOpenTable,
}: {
  onPick: () => void;
  onCreate: () => void;
  onOpenTable?: () => void;
}) {
  const customer = useCartStore((s) => s.customer);
  const setCustomer = useCartStore((s) => s.setCustomer);
  const table = useCartStore((s) => s.table);
  const loyaltyEnabled = !!useBusinessSettings()?.enable_loyalty;

  return (
    <section
      aria-label="Pelanggan"
      className="shrink-0 rounded-xl border border-border bg-card p-3 xl:p-4"
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">Pelanggan</h2>
        <button
          type="button"
          onClick={onCreate}
          className="-mr-1.5 flex h-7 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-primary transition-colors hover:bg-primary/10"
        >
          <UserPlus className="h-3.5 w-3.5" />
          Baru
        </button>
      </div>

      <div className="flex gap-2">
        {customer ? (
          <div className="flex min-w-0 flex-1 items-center gap-2.5 rounded-xl border border-primary/25 bg-primary/5 py-1.5 pl-1.5 pr-1">
            <Tooltip content="Ganti pelanggan" className="flex min-w-0 flex-1">
              <button
                type="button"
                onClick={onPick}
                className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
                  {initials(customer.name)}
                </span>
                <span className="min-w-0 flex-1 leading-tight">
                  <span className="block truncate text-sm font-semibold">
                    {customer.name}
                  </span>
                  <span className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                    {customer.phone && (
                      <span className="truncate">{customer.phone}</span>
                    )}
                    {loyaltyEnabled && (
                      <span className="flex shrink-0 items-center gap-0.5 font-medium text-warning">
                        <Star className="h-3 w-3" />
                        {customer.loyalty_points.toLocaleString("id-ID")} poin
                      </span>
                    )}
                    {!customer.phone && !loyaltyEnabled && (
                      <span>Ketuk untuk ganti</span>
                    )}
                  </span>
                </span>
              </button>
            </Tooltip>
            <Tooltip content="Jadikan pelanggan umum" className="shrink-0">
              <button
                type="button"
                onClick={() => setCustomer(null)}
                aria-label={`Lepas pelanggan ${customer.name}`}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-card hover:text-destructive"
              >
                <X className="h-4 w-4" />
              </button>
            </Tooltip>
          </div>
        ) : (
          <button
            type="button"
            onClick={onPick}
            className="group flex min-w-0 flex-1 items-center gap-2.5 rounded-xl border border-border py-1.5 pl-1.5 pr-2.5 text-left transition-colors hover:border-primary/40 hover:bg-muted/50"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
              <User className="h-4 w-4" />
            </span>
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block truncate text-sm font-medium">
                Pelanggan umum
              </span>
              <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                Pilih pelanggan
              </span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
          </button>
        )}

        {onOpenTable && (
          <Tooltip
            content={
              table
                ? `Meja ${table.name} — ketuk untuk ganti`
                : "Pilih meja / order"
            }
            className="flex shrink-0"
          >
            <button
              type="button"
              onClick={onOpenTable}
              className={cn(
                "flex w-[4.5rem] shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl border text-xs font-medium transition-colors",
                table
                  ? "border-primary/25 bg-primary/5 text-primary"
                  : "border-border text-muted-foreground hover:border-primary/40 hover:bg-muted/50 hover:text-foreground",
              )}
            >
              <Users className="h-4 w-4" />
              <span className="max-w-full truncate px-1">
                {table ? table.name : "Meja"}
              </span>
            </button>
          </Tooltip>
        )}
      </div>
    </section>
  );
}
