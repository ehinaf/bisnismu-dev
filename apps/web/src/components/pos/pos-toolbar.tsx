"use client";

import { useRef } from "react";
import { Barcode, Search, User, Users } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { useCartStore } from "@/lib/stores/cart-store";

/** Kolom cari / scan barcode di kartu katalog. */
export function PosSearch({
  query,
  onQueryChange,
  onSubmitQuery,
  className,
}: {
  query: string;
  onQueryChange: (value: string) => void;
  onSubmitQuery: () => boolean;
  className?: string;
}) {
  const searchRef = useRef<HTMLInputElement>(null);

  return (
    <div className={cn("relative min-w-0", className)}>
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        ref={searchRef}
        type="search"
        placeholder="Cari produk / scan barcode..."
        value={query}
        onChange={(e) => onQueryChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Enter") return;
          // Tidak ada yang cocok → teks dipilih supaya scan berikutnya langsung menimpanya.
          if (onSubmitQuery()) searchRef.current?.focus();
          else searchRef.current?.select();
        }}
        className="pl-9 pr-9"
      />
      <Barcode className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
    </div>
  );
}

/**
 * Tombol Pelanggan & Meja/Order di samping kolom cari (ponsel/tablet kecil —
 * desktop memakai kartu Pelanggan di kolom keranjang). Ponsel: ikon saja.
 */
export function PosOrderButtons({
  onOpenCustomer,
  onOpenTable,
  className,
}: {
  onOpenCustomer: () => void;
  /** Tidak diisi bila fitur meja nonaktif — tombolnya disembunyikan. */
  onOpenTable?: () => void;
  className?: string;
}) {
  const customer = useCartStore((s) => s.customer);
  const table = useCartStore((s) => s.table);

  return (
    <div className={cn("flex gap-2", className)}>
      <ToolbarButton
        icon={User}
        label="Pelanggan"
        active={!!customer}
        activeLabel={customer?.name}
        onClick={onOpenCustomer}
      />
      {onOpenTable && (
        <ToolbarButton
          icon={Users}
          label="Meja / Order"
          active={!!table}
          activeLabel={table?.name}
          onClick={onOpenTable}
        />
      )}
    </div>
  );
}

function ToolbarButton({
  icon: Icon,
  label,
  active,
  activeLabel,
  onClick,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  active?: boolean;
  activeLabel?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      className={cn(
        "flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border px-3 text-sm font-medium transition-colors",
        active
          ? "border-primary/40 bg-primary/10 text-primary"
          : "border-border bg-card hover:bg-muted",
      )}
    >
      <Icon className="h-4 w-4 shrink-0" />
      {/* Ponsel: ikon saja; nama tetap terbaca pembaca layar. */}
      <span className="sr-only max-w-[8rem] truncate sm:not-sr-only">
        {active && activeLabel ? activeLabel : label}
      </span>
    </button>
  );
}
