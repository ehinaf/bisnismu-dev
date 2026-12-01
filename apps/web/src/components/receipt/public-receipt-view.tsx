"use client";

import { useEffect } from "react";
import { Ban, CircleCheck, MessageCircle, Printer, RotateCcw, Share2, type LucideIcon } from "lucide-react";
import { ReceiptPaper } from "@/components/receipt/receipt-paper";
import { Button, buttonVariants } from "@/components/ui/button";
import { copyText } from "@/lib/clipboard";
import { formatCurrency } from "@/lib/format";
import { addMoney, decimal } from "@/lib/money";
import { toast } from "@/lib/stores/toast-store";
import type { PublicReceipt } from "@/lib/types";
import { cn } from "@/lib/utils";
import { toWhatsAppNumber, whatsAppLink } from "@/lib/whatsapp";

type Tone = "success" | "warning" | "danger" | "info";

const TONES: Record<Tone, string> = {
  success: "bg-success/10 text-success",
  warning: "bg-warning/10 text-warning",
  danger: "bg-destructive/10 text-destructive",
  info: "bg-info/10 text-info",
};

/** Judul ringkas untuk pembeli — selalu teks + ikon, bukan warna saja. */
function summarize(receipt: PublicReceipt): { title: string; note: string | null; icon: LucideIcon; tone: Tone } {
  if (receipt.status === "void") {
    return { title: "Transaksi dibatalkan", note: "Struk ini tidak berlaku.", icon: Ban, tone: "danger" };
  }
  if (receipt.transaction_type === "refund") {
    return { title: "Pengembalian dana", note: null, icon: RotateCcw, tone: "info" };
  }
  if (receipt.status === "refunded") {
    return { title: "Transaksi sudah direfund", note: null, icon: RotateCcw, tone: "info" };
  }
  if (receipt.status === "partially_refunded") {
    return { title: "Sebagian sudah direfund", note: null, icon: RotateCcw, tone: "info" };
  }
  // Kasbon di struk = keadaan saat transaksi; cicilan sesudahnya tidak tercatat di sini.
  const debt = addMoney(...receipt.payments.filter((p) => p.method === "Kasbon").map((p) => p.amount));
  if (debt > 0) {
    return {
      title: "Transaksi tercatat",
      note: `Kasbon saat transaksi ${formatCurrency(debt)}`,
      icon: CircleCheck,
      tone: "warning",
    };
  }
  return { title: "Pembayaran berhasil", note: null, icon: CircleCheck, tone: "success" };
}

// Halaman yang dibuka pembeli dari tautan WhatsApp: ringkasan, kertas struk, aksi.
// Saat dicetak hanya kertas struknya yang keluar.
export function PublicReceiptView({ receipt }: { receipt: PublicReceipt }) {
  const { title, note, icon: Icon, tone } = summarize(receipt);
  const total = decimal(receipt.total).abs().toNumber();
  const storePhone = toWhatsAppNumber(receipt.outlet.phone);
  // wa.me hanya untuk nomor seluler (628…), bukan telepon kantor.
  const canChat = !!storePhone?.startsWith("628");

  // Judul tab = nama berkas bawaan saat disimpan sebagai PDF.
  useEffect(() => {
    document.title = `Struk ${receipt.business_name} ${receipt.transaction_number}`;
  }, [receipt]);

  async function share() {
    const url = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({ title: `Struk ${receipt.business_name}`, url });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
      }
    }
    if (await copyText(url)) toast.success("Tautan struk disalin.");
    else toast.error("Tautan tidak bisa disalin. Salin dari bilah alamat.");
  }

  return (
    <div className="flex w-full max-w-sm flex-col gap-4 print:max-w-[80mm]">
      <section aria-label="Ringkasan" className="no-print flex flex-col items-center gap-2 rounded-2xl border border-border bg-card p-5 text-center">
        <span aria-hidden className={cn("flex h-12 w-12 items-center justify-center rounded-full", TONES[tone])}>
          <Icon className="h-6 w-6" />
        </span>
        <p className="text-sm font-semibold">{title}</p>
        <p className={cn("text-3xl font-bold tabular-nums tracking-tight", receipt.status === "void" && "text-muted-foreground line-through")}>
          {formatCurrency(total)}
        </p>
        <p className="text-sm text-muted-foreground">{receipt.business_name}</p>
        {note && <p className={cn("rounded-full px-3 py-1 text-xs font-medium", TONES[tone])}>{note}</p>}
      </section>

      <ReceiptPaper receipt={receipt} className="rounded-2xl" />

      <div className="no-print flex flex-col gap-2">
        <div className="grid grid-cols-2 gap-2">
          <Button className="h-11 rounded-xl" onClick={() => window.print()}>
            <Printer aria-hidden className="h-4 w-4" /> Simpan PDF
          </Button>
          <Button variant="outline" className="h-11 rounded-xl" onClick={() => void share()}>
            <Share2 aria-hidden className="h-4 w-4" /> Bagikan
          </Button>
        </div>
        {canChat && (
          <a
            href={whatsAppLink(`Halo ${receipt.business_name}, saya ingin bertanya tentang transaksi ${receipt.transaction_number}.`, storePhone)}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonVariants({ variant: "outline", className: "h-11 rounded-xl" })}
          >
            <MessageCircle aria-hidden className="h-4 w-4" /> Hubungi toko lewat WhatsApp
          </a>
        )}
        <p className="pt-2 text-center text-xs text-muted-foreground">Struk digital · BisnisMu</p>
      </div>
    </div>
  );
}
