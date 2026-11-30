"use client";

import { Copy, MessageCircle } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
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

export function CommissionSlipModal({ record, onClose }: { record: CommissionPaymentRecord; onClose: () => void }) {
  return (
    <Modal open onClose={onClose} title={`Slip komisi ${record.name}`} description={paidAtLabel(record.paid_at)}>
      <div className="flex flex-col gap-4">
        <Breakdown value={record} totalLabel="Total dibayar" />
        <p className="text-xs text-muted-foreground">{recordedNote(record.expense)}</p>
        <SlipActions slip={record} outletName={record.expense?.outlet_name ?? null} />
      </div>
    </Modal>
  );
}
