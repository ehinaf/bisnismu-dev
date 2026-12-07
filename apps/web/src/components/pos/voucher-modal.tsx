"use client";

import { useEffect, useRef, useState } from "react";
import { CircleAlert, CircleCheck, Loader2, Ticket, UserPlus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { formatCurrency } from "@/lib/format";
import { needsCustomer, voucherState } from "@/lib/promotions";
import { toast } from "@/lib/stores/toast-store";
import type { CheckoutQuote } from "@/lib/types";
import { Tooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

type VoucherProps = {
  /** Kode yang sedang terpasang. */
  code: string | null;
  onChange: (code: string | null) => void;
  hasItems: boolean;
  quote: CheckoutQuote | null;
  quoteLoading: boolean;
  quoteError: string | null;
  /** Diisi bila pemanggil bisa membuka pemilih pelanggan (belum ada pelanggan). */
  onPickCustomer?: () => void;
};

/** Isian kode + status voucher; dipakai modal dan panel mengambang. */
function useVoucherForm({
  open,
  onClose,
  code: voucherCode,
  onChange,
  hasItems,
  quote,
  quoteLoading,
  quoteError,
  onPickCustomer,
}: VoucherProps & { open: boolean; onClose: () => void }) {
  const [code, setCode] = useState(voucherCode ?? "");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) setCode(voucherCode ?? "");
    // Hanya saat dibuka — jangan timpa ketikan kasir saat kode berubah.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const normalized = code.trim().toUpperCase();
  const state = voucherState({
    code: voucherCode,
    hasItems,
    quote,
    loading: quoteLoading,
    error: quoteError,
  });
  const rejected = state.kind === "rejected";
  const dirty = normalized !== (voucherCode ?? "");

  // Kode ditolak → teksnya dipilih supaya bisa langsung diketik ulang.
  useEffect(() => {
    if (open && rejected) inputRef.current?.select();
  }, [open, rejected]);

  // Menutup dengan voucher yang ditolak → lepas otomatis supaya tidak
  // memblokir pembayaran tanpa disadari.
  function close() {
    if (state.kind === "rejected") {
      onChange(null);
      toast.info(`Voucher ${voucherCode} dilepas — ${state.message}`);
    }
    onClose();
  }

  return {
    code,
    setCode,
    inputRef,
    normalized,
    state,
    dirty,
    voucherCode,
    quote,
    apply: () => onChange(normalized || null),
    remove: () => {
      onChange(null);
      setCode("");
      inputRef.current?.focus();
    },
    close,
    // Kodenya tetap terpasang: setelah pelanggan dipilih, potongannya dihitung ulang.
    pickCustomer: onPickCustomer
      ? () => {
          onClose();
          onPickCustomer();
        }
      : undefined,
  };
}

type VoucherForm = ReturnType<typeof useVoucherForm>;

/**
 * Pasang kode voucher dan langsung lihat hasilnya: kode dipasang ke pemanggil,
 * lalu hitungan server (quote) yang sama dengan saat simpan memberi tahu
 * apakah voucher berlaku & berapa potongannya — atau alasannya ditolak.
 * Dipakai pembayaran order yang ditahan dan keranjang kasir di ponsel.
 */
export function VoucherModal({
  open,
  onClose,
  ...props
}: VoucherProps & { open: boolean; onClose: () => void }) {
  const form = useVoucherForm({ open, onClose, ...props });
  return (
    <Modal open={open} onClose={form.close} title="Voucher" description="Masukkan kode voucher dari pelanggan.">
      <VoucherFormBody form={form} />
    </Modal>
  );
}

/**
 * Versi mengambang untuk kasir tablet/desktop: muncul di atas tombol Voucher
 * tanpa menutupi keranjang, ditutup dengan ketuk di luar, Escape, atau F5.
 * Pemanggil memberi posisi (`className`) relatif ke pembungkus `relative`.
 */
export function VoucherPopover({
  open,
  onClose,
  className,
  ...props
}: VoucherProps & { open: boolean; onClose: () => void; className?: string }) {
  const form = useVoucherForm({ open, onClose, ...props });
  if (!open) return null;
  return (
    <>
      <div aria-hidden className="fixed inset-0 z-40" onClick={form.close} />
      <div
        role="dialog"
        aria-label="Voucher"
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.stopPropagation();
            form.close();
          }
        }}
        className={cn(
          "dropdown-pop absolute z-50 w-[22rem] max-w-[calc(100vw-1.5rem)] rounded-2xl border border-border bg-card p-4 shadow-xl",
          className,
        )}
      >
        <div className="mb-3 flex items-start justify-between gap-3">
          <div className="leading-tight">
            <p className="text-sm font-semibold">Voucher</p>
            <p className="mt-0.5 text-xs text-muted-foreground">Masukkan kode voucher dari pelanggan.</p>
          </div>
          <button
            type="button"
            onClick={form.close}
            aria-label="Tutup voucher"
            className="-mr-1.5 -mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <VoucherFormBody form={form} compact />
      </div>
    </>
  );
}

function VoucherFormBody({ form, compact = false }: { form: VoucherForm; compact?: boolean }) {
  const { code, setCode, inputRef, normalized, state, dirty, voucherCode, quote } = form;
  const applied = state.kind === "applied";
  const rejected = state.kind === "rejected";
  return (
      <form
        className={cn("flex flex-col", compact ? "gap-3" : "gap-4")}
        onSubmit={(e) => {
          e.preventDefault();
          if (dirty) form.apply();
        }}
      >
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Ticket className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              ref={inputRef}
              id="voucher-code"
              aria-label="Kode voucher"
              autoFocus
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              onKeyDown={(e) => {
                // F5 kedua kali (kebiasaan membuka voucher) jangan memuat ulang
                // halaman — keranjang akan hilang.
                if (e.key === "F5") e.preventDefault();
                // Tombol "Pakai" sudah nonaktif setelah kode terpasang, jadi Enter
                // kedua ditangani di sini: selesai, kecuali kodenya ditolak.
                if (e.key !== "Enter" || dirty || !voucherCode) return;
                e.preventDefault();
                if (!rejected) form.close();
              }}
              placeholder="mis. HEMAT10"
              autoComplete="off"
              spellCheck={false}
              className="h-11 rounded-xl pl-10 font-mono text-base uppercase tracking-wider placeholder:font-sans placeholder:normal-case placeholder:tracking-normal"
            />
          </div>
          <Button
            type="submit"
            className="h-11 rounded-xl px-5"
            disabled={!dirty || (!normalized && !voucherCode)}
          >
            {normalized || !voucherCode ? "Pakai" : "Hapus"}
          </Button>
        </div>

        {/* Status voucher terpasang */}
        {voucherCode && !dirty && (
          <div aria-live="polite">
            {state.kind === "waiting" ? (
              <StatusBox
                tone="muted"
                icon={Ticket}
                title={`Voucher ${voucherCode} terpasang`}
                onRemove={form.remove}
              >
                Akan dicek saat keranjang berisi produk.
              </StatusBox>
            ) : state.kind === "checking" ? (
              <StatusBox
                tone="muted"
                icon={Loader2}
                spin
                title={`Mengecek ${voucherCode}…`}
              >
                Menghitung potongan untuk keranjang ini.
              </StatusBox>
            ) : state.kind === "rejected" ? (
              <StatusBox
                tone="error"
                icon={CircleAlert}
                title="Voucher tidak bisa dipakai"
                onRemove={form.remove}
              >
                {state.message}
                {form.pickCustomer && needsCustomer(state.message) && (
                  <Button type="button" size="sm" className="mt-2 flex rounded-lg" onClick={form.pickCustomer}>
                    <UserPlus className="h-4 w-4" /> Pilih pelanggan
                  </Button>
                )}
              </StatusBox>
            ) : state.kind === "applied" ? (
              <StatusBox
                tone="success"
                icon={CircleCheck}
                title={`Voucher ${voucherCode} berlaku`}
                onRemove={form.remove}
              >
                Hemat{" "}
                <span className="font-semibold">
                  {formatCurrency(state.amount)}
                </span>
                {quote && (
                  <>
                    {" "}
                    · total jadi{" "}
                    <span className="font-semibold">
                      {formatCurrency(quote.total)}
                    </span>
                  </>
                )}
              </StatusBox>
            ) : (
              <StatusBox
                tone="muted"
                icon={Ticket}
                title={`Voucher ${voucherCode} terpasang`}
                onRemove={form.remove}
              >
                Potongan dihitung saat transaksi disimpan.
              </StatusBox>
            )}
          </div>
        )}

        {!voucherCode && (
          <p className="text-xs text-muted-foreground">
            Voucher dicek langsung: masa berlaku, batas pemakaian, dan minimal
            belanja.
          </p>
        )}

        <div className={cn("flex justify-end", !compact && "border-t border-border pt-4")}>
          <Button
            type="button"
            size={compact ? "sm" : "default"}
            variant={applied ? "default" : "outline"}
            onClick={form.close}
          >
            {applied ? "Selesai" : "Tutup"}
          </Button>
        </div>
      </form>
  );
}

function StatusBox({
  tone,
  icon: Icon,
  spin = false,
  title,
  children,
  onRemove,
}: {
  tone: "success" | "error" | "muted";
  icon: React.ComponentType<{ className?: string }>;
  spin?: boolean;
  title: string;
  children: React.ReactNode;
  onRemove?: () => void;
}) {
  const toneClass =
    tone === "success"
      ? "border-success/25 bg-success/10 text-success"
      : tone === "error"
        ? "border-destructive/25 bg-destructive/10 text-destructive"
        : "border-border bg-muted/50 text-foreground";
  return (
    <div
      className={`flex items-start gap-3 rounded-xl border px-3.5 py-3 ${toneClass}`}
    >
      <Icon
        className={`mt-0.5 h-5 w-5 shrink-0 ${spin ? "animate-spin" : ""}`}
      />
      <div className="min-w-0 flex-1 leading-snug">
        <p className="text-sm font-semibold">{title}</p>
        <p className="mt-0.5 text-sm text-muted-foreground">{children}</p>
      </div>
      {onRemove && (
        <Tooltip content="Lepas voucher" className="-mr-1 shrink-0">
          <button
            type="button"
            onClick={onRemove}
            aria-label="Lepas voucher"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-card hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </Tooltip>
      )}
    </div>
  );
}
