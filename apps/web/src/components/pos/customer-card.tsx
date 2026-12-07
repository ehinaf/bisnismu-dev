"use client";

import { ChevronRight, Star, User, UserPlus, Users, X } from "lucide-react";
import { initials } from "@/components/shell/sidebar";
import { useCartStore } from "@/lib/stores/cart-store";
import { useBusinessSettings } from "@/lib/stores/settings-store";
import { cn } from "@/lib/utils";
import { Tooltip } from "@/components/ui/tooltip";

/**
 * Baris "Pelanggan" di atas keranjang kasir. Belum dipilih → "Pelanggan umum"
 * untuk memilih; sudah dipilih → avatar, nama, HP, poin, tombol lepas. Tombol
 * ikon di sampingnya membuka formulir pelanggan baru; Meja/Order (bila fitur
 * meja aktif) ada paling kanan.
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
    // Satu baris saja — tinggi kolom kanan disisakan untuk daftar keranjang.
    <section
      aria-label="Pelanggan"
      className="shrink-0 rounded-xl border border-border bg-card p-2"
    >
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

        <Tooltip content="Pelanggan baru" className="flex shrink-0">
          <button
            type="button"
            onClick={onCreate}
            aria-label="Tambah pelanggan baru"
            className="flex w-12 shrink-0 items-center justify-center rounded-xl border border-border text-primary transition-colors hover:border-primary/40 hover:bg-primary/5"
          >
            <UserPlus className="h-4 w-4" />
          </button>
        </Tooltip>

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
