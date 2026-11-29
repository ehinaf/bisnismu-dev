"use client";

import { useEffect, useState } from "react";
import { CircleAlert, CircleCheck, Loader2, Ticket, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { formatCurrency } from "@/lib/format";
import { useCartStore } from "@/lib/stores/cart-store";
import { toast } from "@/lib/stores/toast-store";
import type { CheckoutQuote } from "@/lib/types";
import { Tooltip } from "@/components/ui/tooltip";

/**
 * Pasang kode voucher dan langsung lihat hasilnya: kode dipasang ke keranjang,
 * lalu hitungan server (quote) yang sama dengan saat simpan memberi tahu
 * apakah voucher berlaku & berapa potongannya — atau alasannya ditolak.
 */
export function VoucherModal({
  open,
  onClose,
  quote,
  quoteLoading,
  quoteError,
}: {
  open: boolean;
  onClose: () => void;
  quote: CheckoutQuote | null;
  quoteLoading: boolean;
  quoteError: string | null;
}) {
  const voucherCode = useCartStore((s) => s.voucherCode);
  const setVoucherCode = useCartStore((s) => s.setVoucherCode);
  const hasItems = useCartStore((s) => s.items.length > 0);
  const [code, setCode] = useState(voucherCode ?? "");

  useEffect(() => {
    if (open) setCode(voucherCode ?? "");
    // Hanya saat dibuka — jangan timpa ketikan kasir saat kode berubah.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const normalized = code.trim().toUpperCase();
  const voucherError =
    voucherCode && quoteError && /voucher/i.test(quoteError)
      ? quoteError
      : null;
  const applied = voucherCode && quote?.voucher ? quote.voucher : null;
  const checking = !!voucherCode && hasItems && quoteLoading;
  const dirty = normalized !== (voucherCode ?? "");

  function apply() {
    setVoucherCode(normalized || null);
  }

  function remove() {
    setVoucherCode(null);
    setCode("");
  }

  // Menutup dengan voucher yang ditolak → lepas otomatis supaya tidak
  // memblokir pembayaran tanpa disadari.
  function close() {
    if (voucherError && voucherCode) {
      setVoucherCode(null);
      toast.info(`Voucher ${voucherCode} dilepas — ${voucherError}`);
    }
    onClose();
  }

  return (
    <Modal
      open={open}
      onClose={close}
      title="Voucher"
      description="Masukkan kode voucher dari pelanggan."
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (dirty) apply();
          else close();
        }}
      >
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Ticket className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="voucher-code"
              aria-label="Kode voucher"
              autoFocus
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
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
            {!hasItems ? (
              <StatusBox
                tone="muted"
                icon={Ticket}
                title={`Voucher ${voucherCode} terpasang`}
              >
                Akan dicek saat keranjang berisi produk.
              </StatusBox>
            ) : checking ? (
              <StatusBox
                tone="muted"
                icon={Loader2}
                spin
                title={`Mengecek ${voucherCode}…`}
              >
                Menghitung potongan untuk keranjang ini.
              </StatusBox>
            ) : voucherError ? (
              <StatusBox
                tone="error"
                icon={CircleAlert}
                title="Voucher tidak bisa dipakai"
                onRemove={remove}
              >
                {voucherError}
              </StatusBox>
            ) : applied ? (
              <StatusBox
                tone="success"
                icon={CircleCheck}
                title={`Voucher ${applied.code} berlaku`}
                onRemove={remove}
              >
                Hemat{" "}
                <span className="font-semibold">
                  {formatCurrency(applied.amount)}
                </span>{" "}
                untuk transaksi ini.
              </StatusBox>
            ) : (
              <StatusBox
                tone="muted"
                icon={Ticket}
                title={`Voucher ${voucherCode} terpasang`}
                onRemove={remove}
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

        <div className="flex justify-end border-t border-border pt-4">
          <Button
            type="button"
            variant={applied ? "default" : "outline"}
            onClick={close}
          >
            {applied ? "Selesai" : "Tutup"}
          </Button>
        </div>
      </form>
    </Modal>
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
