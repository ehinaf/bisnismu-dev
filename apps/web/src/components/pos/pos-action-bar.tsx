"use client";

import Link from "next/link";
import {
  ChevronRight,
  ListOrdered,
  PauseCircle,
  ReceiptText,
  Ticket,
} from "lucide-react";
import { Kbd } from "@/components/ui/kbd";
import { cn } from "@/lib/utils";
import { formatCurrency, formatPercent } from "@/lib/format";
import { useCartStore } from "@/lib/stores/cart-store";
import type { CheckoutQuote, Tax } from "@/lib/types";
import { Tooltip } from "@/components/ui/tooltip";
import type { VoucherState } from "@/lib/promotions";
import { VoucherPopover } from "@/components/pos/voucher-modal";

// Tombol aksi di bar bawah kasir: ikon + label + status singkat (voucher
// terpasang, pajak aktif) + pintasan keyboard. Nonaktif dengan alasan yang jelas.
function ActionButton({
  icon: Icon,
  label,
  status,
  tone = "default",
  shortcut,
  disabled,
  disabledHint,
  pressed,
  className,
  onClick,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  /** Teks status kecil di bawah label, mis. kode voucher. */
  status?: string;
  tone?: "default" | "success" | "danger";
  shortcut: string;
  disabled?: boolean;
  disabledHint?: string;
  pressed?: boolean;
  className?: string;
  onClick?: () => void;
}) {
  return (
    <Tooltip content={disabled ? disabledHint : null} className={cn("flex", className)}>
      <button
        type="button"
        disabled={disabled}
        aria-expanded={pressed}
        onClick={onClick}
        className={cn(
          "flex h-12 min-w-0 items-center gap-2.5 rounded-xl border pl-2 pr-3 text-left transition-colors",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          tone === "success"
            ? "border-success/30 bg-success/10"
            : tone === "danger"
              ? "border-destructive/30 bg-destructive/10"
              : "border-border bg-card",
          disabled
            ? "cursor-not-allowed opacity-50"
            : tone === "success"
              ? "hover:bg-success/15"
              : tone === "danger"
                ? "hover:bg-destructive/15"
                : "hover:border-primary/40 hover:bg-muted/50",
          pressed && "border-primary/50 ring-2 ring-primary/15",
        )}
      >
        <span
          className={cn(
            "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg",
            tone === "success"
              ? "bg-success/15 text-success"
              : tone === "danger"
                ? "bg-destructive/15 text-destructive"
                : "bg-primary/10 text-primary",
          )}
        >
          <Icon className="h-4 w-4" />
        </span>
        <span className="min-w-0 leading-tight">
          <span className="block whitespace-nowrap text-sm font-medium">{label}</span>
          {status && (
            <span
              className={cn(
                "block max-w-[8rem] truncate text-xs xl:max-w-[9rem]",
                tone === "success"
                  ? "text-success"
                  : tone === "danger"
                    ? "text-destructive"
                    : "text-muted-foreground",
              )}
            >
              {status}
            </span>
          )}
        </span>
        <Kbd className="ml-1 hidden 2xl:inline-flex">{shortcut}</Kbd>
      </button>
    </Tooltip>
  );
}

export function PosActionBar({
  taxes,
  taxPopoverOpen,
  onTaxPopoverChange,
  voucherOpen,
  onVoucherOpenChange,
  voucherProps,
  voucher,
  onHoldOrder,
  holding,
  quote,
  openOrdersCount,
  heldOrdersLabel,
}: {
  taxes: Tax[];
  // Dikendalikan halaman kasir supaya hotkey F6 bisa membuka/menutupnya.
  taxPopoverOpen: boolean;
  onTaxPopoverChange: (open: boolean) => void;
  /** Panel voucher mengambang — dikendalikan halaman supaya F5 bisa membukanya. */
  voucherOpen: boolean;
  onVoucherOpenChange: (open: boolean) => void;
  voucherProps: Omit<React.ComponentProps<typeof VoucherPopover>, "open" | "onClose" | "className">;
  /** Keadaan voucher terpasang (berlaku / ditolak / dicek). */
  voucher: VoucherState;
  onHoldOrder: () => void;
  holding: boolean;
  /** Hitungan server untuk keranjang saat ini (nominal pajak & voucher). */
  quote: CheckoutQuote | null;
  /** Jumlah order yang sedang ditahan / meja terbuka di outlet ini. */
  openOrdersCount: number;
  /** "Meja / Order" bila fitur meja aktif, selain itu "Order ditahan". */
  heldOrdersLabel: string;
}) {
  const voucherCode = useCartStore((s) => s.voucherCode);
  const hasItems = useCartStore((s) => s.items.length > 0);

  const activeTaxes = taxes.filter((t) => t.is_active);
  const taxStatus =
    activeTaxes.length === 0
      ? "Tidak ada"
      : activeTaxes.length === 1
        ? `${activeTaxes[0].name} ${formatPercent(activeTaxes[0].rate)}`
        : `${activeTaxes.length} aktif`;

  return (
    <div className="no-print hidden shrink-0 items-center gap-2 rounded-xl border border-border bg-card p-2 md:flex">
      <div className="relative min-w-0">
      <ActionButton
        icon={Ticket}
        label="Voucher"
        status={
          !voucherCode
            ? "Pakai kode"
            : voucher.kind === "applied"
              ? `${voucherCode} · −${formatCurrency(voucher.amount)}`
              : voucher.kind === "rejected"
                ? `${voucherCode} · ditolak`
                : voucherCode
        }
        tone={
          voucher.kind === "applied"
            ? "success"
            : voucher.kind === "rejected"
              ? "danger"
              : "default"
        }
        shortcut="F5"
        pressed={voucherOpen}
        onClick={() => onVoucherOpenChange(!voucherOpen)}
      />
      <VoucherPopover
        {...voucherProps}
        open={voucherOpen}
        onClose={() => onVoucherOpenChange(false)}
        className="bottom-full left-0 mb-2"
      />
      </div>

      {/* Tablet: pajak sudah terlihat di rincian keranjang — tombolnya hanya di layar lebar. */}
      <div className="relative hidden lg:block">
        <ActionButton
          icon={ReceiptText}
          label="Pajak & biaya"
          status={taxStatus}
          shortcut="F6"
          pressed={taxPopoverOpen}
          onClick={() => onTaxPopoverChange(!taxPopoverOpen)}
        />
        {taxPopoverOpen && (
          <>
            <div
              className="fixed inset-0 z-40"
              onClick={() => onTaxPopoverChange(false)}
            />
            <div
              role="dialog"
              aria-label="Pajak & biaya aktif"
              onKeyDown={(e) => e.key === "Escape" && onTaxPopoverChange(false)}
              className="dropdown-pop absolute bottom-full left-0 z-50 mb-2 w-72 rounded-xl border border-border bg-card p-1 shadow-lg"
            >
              <p className="px-2.5 pb-1.5 pt-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Pajak &amp; biaya aktif
              </p>
              {activeTaxes.length === 0 ? (
                <p className="px-2.5 pb-2.5 text-sm text-muted-foreground">
                  Tidak ada pajak atau biaya layanan aktif.
                </p>
              ) : (
                <ul className="flex flex-col">
                  {activeTaxes.map((t) => (
                    <li
                      key={t.id}
                      className="flex items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-sm"
                    >
                      <span className="min-w-0 leading-tight">
                        <span className="block truncate font-medium">
                          {t.name}
                        </span>
                        <span className="block text-xs text-muted-foreground">
                          {t.tax_kind === "service_charge"
                            ? "Biaya layanan"
                            : "Pajak"}
                        </span>
                      </span>
                      <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs font-semibold tabular-nums">
                        {formatPercent(t.rate)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <div className="mt-1 border-t border-border px-2.5 pb-2 pt-2.5 text-xs">
                {quote ? (
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">
                      Untuk keranjang ini
                    </span>
                    <span className="font-semibold tabular-nums">
                      {formatCurrency(
                        Number(quote.tax_total) +
                          Number(quote.service_charge_total),
                      )}
                    </span>
                  </div>
                ) : (
                  <p className="text-muted-foreground">
                    Dihitung otomatis dari isi keranjang.
                  </p>
                )}
              </div>
            </div>
          </>
        )}
      </div>

      <ActionButton
        icon={PauseCircle}
        label={holding ? "Menahan..." : "Hold Order"}
        status={hasItems ? "Simpan, lanjut nanti" : "Keranjang kosong"}
        shortcut="F8"
        disabled={holding || !hasItems}
        disabledHint="Tambahkan produk ke keranjang dulu"
        onClick={onHoldOrder}
      />

      {/* Kanan: pintasan ke order yang ditahan + petunjuk keyboard */}
      <div className="ml-auto flex items-center gap-3">
        <div className="hidden items-center gap-3 text-xs text-muted-foreground 2xl:flex">
          <span className="flex items-center gap-1.5">
            <Kbd>/</Kbd> Cari
          </span>
          <span className="flex items-center gap-1.5">
            <Kbd>F9</Kbd> Bayar
          </span>
        </div>
        <Link
          href="/tables"
          title={heldOrdersLabel}
          className="flex h-12 items-center gap-2 rounded-xl px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <ListOrdered className="h-4 w-4" />
          <span className="hidden whitespace-nowrap 2xl:inline">{heldOrdersLabel}</span>
          <span className="sr-only 2xl:hidden">{heldOrdersLabel}</span>
          {openOrdersCount > 0 && (
            <span className="flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-primary px-1.5 text-xs font-semibold tabular-nums text-primary-foreground">
              {openOrdersCount}
            </span>
          )}
          <ChevronRight className="hidden h-4 w-4 2xl:block" />
        </Link>
      </div>
    </div>
  );
}
