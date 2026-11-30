"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Modal } from "@/components/ui/modal";
import { formatCurrency } from "@/lib/format";
import { subtractMoney } from "@/lib/money";

/**
 * Kerangka form promo & voucher: kiri isian, kanan pratinjau, tombol simpan
 * menempel di bawah. Menutup form yang sudah diubah minta konfirmasi.
 * `onSubmit` mengembalikan false bila ada isian salah → kolom pertama yang
 * bertanda `data-invalid` digulung ke tampilan dan difokus.
 */
export function PromoFormModal({
  title,
  description,
  dirty,
  saving,
  error,
  submitLabel,
  preview,
  onClose,
  onSubmit,
  children,
}: {
  title: string;
  description: string;
  dirty: boolean;
  saving: boolean;
  error: string | null;
  submitLabel: string;
  preview: React.ReactNode;
  onClose: () => void;
  onSubmit: () => boolean;
  children: React.ReactNode;
}) {
  const [confirmClose, setConfirmClose] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  function requestClose() {
    if (dirty) setConfirmClose(true);
    else onClose();
  }

  function revealError() {
    // Dua frame: bagian lipat yang berisi error baru dirender di frame pertama.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const field = formRef.current?.querySelector<HTMLElement>("[data-invalid]");
        field?.scrollIntoView({ block: "center" });
        field?.querySelector<HTMLElement>("input, button")?.focus();
      }),
    );
  }

  return (
    <>
      <Modal
        open
        onClose={requestClose}
        title={title}
        description={description}
        className="sm:max-w-lg md:h-[min(46rem,calc(100dvh-2rem))] md:max-h-[calc(100dvh-2rem)] md:max-w-4xl"
        bodyClassName="p-0 md:overflow-hidden"
      >
        <form
          ref={formRef}
          noValidate
          className="flex flex-col md:h-full"
          onSubmit={(e) => {
            e.preventDefault();
            if (!onSubmit()) revealError();
          }}
        >
          <div className="flex min-h-0 flex-1 flex-col md:flex-row">
            <div className="flex min-w-0 flex-1 flex-col gap-5 p-5 md:overflow-y-auto md:overscroll-contain">
              {children}
            </div>
            <aside
              aria-label="Pratinjau"
              className="flex flex-col gap-3 border-t border-border bg-muted/40 p-5 md:w-[21rem] md:shrink-0 md:overflow-y-auto md:border-l md:border-t-0"
            >
              <p className="text-sm font-semibold">Pratinjau</p>
              {preview}
            </aside>
          </div>
          <div className="sticky bottom-0 flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-border bg-card px-5 py-3">
            {error && (
              <p role="alert" className="mr-auto min-w-0 text-sm text-destructive">
                {error}
              </p>
            )}
            <Button type="button" variant="outline" onClick={requestClose}>
              Batal
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Menyimpan..." : submitLabel}
            </Button>
          </div>
        </form>
      </Modal>
      <ConfirmDialog
        open={confirmClose}
        title="Buang perubahan?"
        description="Isian yang belum disimpan akan hilang."
        confirmLabel="Buang"
        destructive
        onConfirm={onClose}
        onClose={() => setConfirmClose(false)}
      />
    </>
  );
}

/** Contoh hitungan potongan supaya efek isian langsung terlihat. */
export function ExampleBox({
  baseLabel,
  base,
  amount,
  warnings = [],
  note,
}: {
  baseLabel: string;
  base: number;
  /** null = nilai potongan belum diisi dengan benar. */
  amount: number | null;
  warnings?: string[];
  note?: string | null;
}) {
  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-border bg-card p-4 text-sm">
      <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Contoh hitungan</p>
      {amount === null ? (
        <p className="text-muted-foreground">Isi nilai potongan untuk melihat contoh.</p>
      ) : (
        <dl className="flex flex-col gap-1">
          <div className="flex justify-between gap-3">
            <dt className="text-muted-foreground">{baseLabel}</dt>
            <dd className="tabular-nums">{formatCurrency(base)}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-muted-foreground">Potongan</dt>
            <dd className="tabular-nums text-success">− {formatCurrency(amount)}</dd>
          </div>
          <div className="mt-1 flex justify-between gap-3 border-t border-border pt-2 font-semibold">
            <dt>Jadi</dt>
            <dd className="tabular-nums">{formatCurrency(subtractMoney(base, amount))}</dd>
          </div>
        </dl>
      )}
      <p className="text-xs text-muted-foreground">Sebelum pajak &amp; biaya.{note ? ` ${note}` : ""}</p>
      {warnings.map((w) => (
        <p key={w} className="rounded-lg bg-warning/10 px-2.5 py-1.5 text-xs font-medium text-warning">
          {w}
        </p>
      ))}
    </div>
  );
}
