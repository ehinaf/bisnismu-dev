"use client";

import { useState } from "react";
import { Copy, MessageCircle } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { apiClient, ApiError } from "@/lib/api-client";
import { copyText } from "@/lib/clipboard";
import { paidAtLabel, slipText, type CommissionSlip } from "@/lib/commissions";
import { formatCurrency } from "@/lib/format";
import { toast } from "@/lib/stores/toast-store";
import { whatsAppLink } from "@/lib/whatsapp";
import type { CommissionBreakdown, CommissionPaymentRecord } from "@/lib/types";

/** Komisi − potongan = total; dipakai sebelum bayar, sesudahnya, dan di riwayat. */
export function Breakdown({ value, totalLabel }: { value: CommissionBreakdown; totalLabel: string }) {
  return (
    <dl className="flex flex-col gap-2 rounded-xl border border-border p-4 text-sm">
      <div className="flex justify-between gap-3">
        <dt className="text-muted-foreground">Komisi dari {value.jobs} pekerjaan</dt>
        <dd className="tabular-nums">{formatCurrency(value.gross)}</dd>
      </div>
      {Number(value.deductions) > 0 && (
        <div className="flex justify-between gap-3">
          <dt className="text-muted-foreground">Potongan refund / pembatalan</dt>
          <dd className="tabular-nums text-destructive">-{formatCurrency(value.deductions)}</dd>
        </div>
      )}
      <div className="flex items-baseline justify-between gap-3 border-t border-border pt-2.5">
        <dt className="font-semibold">{totalLabel}</dt>
        <dd className="text-2xl font-bold tabular-nums text-primary">{formatCurrency(value.amount)}</dd>
      </div>
    </dl>
  );
}

export function SlipActions({ slip, outletName }: { slip: CommissionSlip; outletName: string | null }) {
  const text = slipText(slip, outletName);
  return (
    <div className="grid grid-cols-2 gap-2">
      {/* Tanpa nomor tujuan: nomor staf tidak dibagikan ke layar ini, kontaknya dipilih di WhatsApp. */}
      <a href={whatsAppLink(text)} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "outline" })}>
        <MessageCircle aria-hidden className="h-4 w-4 text-success" /> Kirim WhatsApp
      </a>
      <Button
        type="button"
        variant="outline"
        onClick={async () => {
          if (await copyText(text)) toast.success("Slip disalin.");
          else toast.error("Gagal menyalin slip.");
        }}
      >
        <Copy aria-hidden className="h-4 w-4" /> Salin slip
      </Button>
    </div>
  );
}

export function recordedNote(expense: CommissionPaymentRecord["expense"]) {
  if (!expense) return "Dibayar sebelum komisi otomatis dicatat di Pengeluaran.";
  const where = expense.outlet_name ? ` ${expense.outlet_name}` : "";
  return `Tercatat di Pengeluaran${where}${expense.from_drawer ? ", dibayar dari laci" : ""}.`;
}

export function CommissionSlipModal({
  record,
  onClose,
  onCancelled,
}: {
  record: CommissionPaymentRecord;
  onClose: () => void;
  /** Ada = boleh membatalkan pembayaran ini (manajemen). */
  onCancelled?: () => void;
}) {
  const [cancelling, setCancelling] = useState(false);
  if (cancelling && onCancelled) {
    return <CancelPayment record={record} onBack={() => setCancelling(false)} onDone={onCancelled} />;
  }
  return (
    <Modal open onClose={onClose} title={`Slip komisi ${record.name}`} description={paidAtLabel(record.paid_at)}>
      <div className="flex flex-col gap-4">
        <Breakdown value={record} totalLabel="Total dibayar" />
        <p className="text-xs text-muted-foreground">{recordedNote(record.expense)}</p>
        <SlipActions slip={record} outletName={record.expense?.outlet_name ?? null} />
        {onCancelled && (
          <button
            type="button"
            onClick={() => setCancelling(true)}
            className="self-center rounded-md px-2 py-1 text-sm font-medium text-destructive hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Batalkan pembayaran ini
          </button>
        )}
      </div>
    </Modal>
  );
}

/** Salah bayar / salah orang: komisi kembali terutang dan pengeluarannya dihapus. */
function CancelPayment({
  record,
  onBack,
  onDone,
}: {
  record: CommissionPaymentRecord;
  onBack: () => void;
  onDone: () => void;
}) {
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const valid = reason.trim().length >= 3;

  async function submit() {
    setSubmitting(true);
    setError(null);
    try {
      await apiClient.post("/commissions/payments/cancel", {
        user_id: record.user_id,
        paid_at: record.paid_at,
        reason: reason.trim(),
      });
      toast.success(`Pembayaran komisi ${record.name} dibatalkan.`);
      onDone();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal membatalkan pembayaran.");
      setSubmitting(false);
    }
  }

  return (
    <Modal open onClose={() => !submitting && onBack()} title="Batalkan pembayaran komisi?">
      <div className="flex flex-col gap-4">
        <ul className="flex list-disc flex-col gap-1 pl-5 text-sm text-muted-foreground">
          <li>
            {formatCurrency(record.amount)} untuk {record.name} kembali menjadi komisi terutang.
          </li>
          {record.expense && <li>Catatan pengeluarannya ikut dihapus.</li>}
          {record.expense?.from_drawer && (
            <li>Uangnya dicatat kembali masuk laci bila shift saat itu masih buka; laci shift yang sudah ditutup tidak diubah.</li>
          )}
        </ul>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="cancel-commission-reason">Alasan pembatalan</Label>
          <textarea
            id="cancel-commission-reason"
            rows={3}
            autoFocus
            maxLength={255}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Mis. salah pilih staf"
            aria-describedby="cancel-commission-hint"
            className="w-full resize-none rounded-lg border border-input bg-card px-3 py-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
          />
          <p id="cancel-commission-hint" className="text-xs text-muted-foreground">
            Minimal 3 karakter. Alasan dan nama Anda tercatat di log audit.
          </p>
        </div>
        {error && (
          <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="outline" disabled={submitting} onClick={onBack}>
            Kembali
          </Button>
          <Button variant="destructive" disabled={!valid || submitting} onClick={submit}>
            {submitting ? "Memproses..." : "Batalkan pembayaran"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
