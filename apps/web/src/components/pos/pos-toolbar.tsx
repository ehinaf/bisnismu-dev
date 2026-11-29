"use client";

import { useEffect, useRef } from "react";
import { Barcode, Search, User, Users, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Kbd } from "@/components/ui/kbd";
import { cn } from "@/lib/utils";
import { useCartStore } from "@/lib/stores/cart-store";
import { Tooltip } from "@/components/ui/tooltip";

/**
 * Kolom cari / scan barcode di kartu katalog. Tombol "/" di mana saja (selama
 * tidak sedang mengetik & tidak ada dialog) langsung memfokuskan kolom ini.
 */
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

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (
        t &&
        (t.isContentEditable ||
          ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName))
      )
        return;
      if (document.querySelector("[role=dialog]")) return;
      e.preventDefault();
      searchRef.current?.focus();
      searchRef.current?.select();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className={cn("relative min-w-0", className)}>
      <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        ref={searchRef}
        type="search"
        placeholder="Cari produk, SKU, atau scan barcode…"
        aria-label="Cari produk atau scan barcode"
        value={query}
        onChange={(e) => onQueryChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape" && query) {
            e.preventDefault();
            onQueryChange("");
            return;
          }
          if (e.key !== "Enter") return;
          // Tidak ada yang cocok → teks dipilih supaya scan berikutnya langsung menimpanya.
          if (onSubmitQuery()) searchRef.current?.focus();
          else searchRef.current?.select();
        }}
        className="h-11 rounded-xl bg-muted/50 pl-10 pr-11 transition-colors focus-visible:bg-card [&::-webkit-search-cancel-button]:hidden"
      />
      {query ? (
        <button
          type="button"
          onClick={() => {
            onQueryChange("");
            searchRef.current?.focus();
          }}
          aria-label="Hapus pencarian"
          className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <X className="h-4 w-4" />
        </button>
      ) : (
        <>
          {/* Desktop: petunjuk pintasan "/"; layar sentuh: ikon barcode. */}
          <Kbd className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 lg:inline-flex">
            /
          </Kbd>
          <Barcode className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground lg:hidden" />
        </>
      )}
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
    <Tooltip
      content={active && activeLabel ? `${label}: ${activeLabel}` : label}
      side="bottom"
      className="shrink-0"
    >
      <button
        type="button"
        onClick={onClick}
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
    </Tooltip>
  );
}
