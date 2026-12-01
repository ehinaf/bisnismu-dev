"use client";

import { useEffect, useState } from "react";
import { Bluetooth, BluetoothOff, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ChoiceCards } from "@/components/ui/choice-cards";
import { Modal } from "@/components/ui/modal";
import {
  connectPrinter,
  disconnectPrinter,
  isBluetoothSupported,
  printBytes,
  PrinterError,
  usePrinterStore,
} from "@/lib/printer/bluetooth";
import { buildTestPage, type PaperWidth } from "@/lib/printer/escpos";
import { usePrinterPreferences, type PrintMode } from "@/lib/printer/preferences";
import { toast } from "@/lib/stores/toast-store";

const MODES: Array<{ value: PrintMode; label: string; hint: string }> = [
  { value: "browser", label: "Dialog cetak browser", hint: "Printer USB/Wi-Fi yang terpasang di perangkat, atau simpan PDF" },
  { value: "bluetooth", label: "Printer Bluetooth", hint: "Printer thermal BLE — langsung cetak tanpa dialog" },
];
const PAPERS: Array<{ value: "58" | "80"; label: string; hint: string }> = [
  { value: "58", label: "58 mm", hint: "Printer genggam/kecil (32 huruf per baris)" },
  { value: "80", label: "80 mm", hint: "Printer meja (48 huruf per baris)" },
];

/** Pengaturan printer struk untuk perangkat ini (tersimpan di perangkat, bukan di server). */
export function PrinterDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { mode, paper, load, update } = usePrinterPreferences();
  const { status, name } = usePrinterStore();
  const [supported, setSupported] = useState(true);

  useEffect(() => {
    load();
    setSupported(isBluetoothSupported());
  }, [load]);

  async function connect() {
    try {
      const connected = await connectPrinter();
      toast.success(`Tersambung ke ${connected}.`);
    } catch (err) {
      toast.error(err instanceof PrinterError ? err.message : "Gagal menyambung ke printer.");
    }
  }

  async function testPrint() {
    try {
      if (status === "disconnected") await connectPrinter();
      await printBytes(buildTestPage(paper));
      toast.success("Halaman tes dikirim ke printer.");
    } catch (err) {
      toast.error(err instanceof PrinterError ? err.message : "Gagal mencetak halaman tes.");
    }
  }

  const busy = status === "connecting" || status === "printing";

  return (
    <Modal open={open} onClose={onClose} title="Printer struk" description="Berlaku untuk perangkat ini saja" className="max-w-lg">
      <div className="flex flex-col gap-5">
        <ChoiceCards name="print-mode" label="Cara cetak" value={mode} options={MODES} onChange={(m) => update({ mode: m })} />

        {mode === "bluetooth" && (
          <>
            {!supported && (
              <p role="alert" className="rounded-xl bg-warning/10 px-3 py-2.5 text-sm text-warning">
                Browser ini belum mendukung printer Bluetooth. Pakai Chrome di tablet Android atau laptop Windows, dan
                buka BisnisMu lewat alamat https.
              </p>
            )}
            <ChoiceCards
              name="paper"
              label="Lebar kertas"
              value={String(paper) as "58" | "80"}
              options={PAPERS}
              onChange={(p) => update({ paper: Number(p) as PaperWidth })}
            />
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border px-3 py-3">
              <span className="flex min-w-0 items-center gap-2.5 text-sm">
                {status === "disconnected" ? (
                  <BluetoothOff aria-hidden className="h-4 w-4 shrink-0 text-muted-foreground" />
                ) : (
                  <Bluetooth aria-hidden className="h-4 w-4 shrink-0 text-primary" />
                )}
                <span className="min-w-0">
                  <span className="block font-medium">
                    {status === "connecting"
                      ? "Menyambung..."
                      : status === "disconnected"
                        ? "Belum tersambung"
                        : (name ?? "Printer Bluetooth")}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {status === "disconnected"
                      ? "Nyalakan printer, lalu tekan Hubungkan dan pilih namanya."
                      : status === "printing"
                        ? "Sedang mencetak"
                        : "Tersambung"}
                  </span>
                </span>
              </span>
              {status === "disconnected" || status === "connecting" ? (
                <Button size="sm" disabled={!supported || busy} onClick={() => void connect()}>
                  Hubungkan
                </Button>
              ) : (
                <Button size="sm" variant="ghost" disabled={busy} onClick={disconnectPrinter}>
                  Putuskan
                </Button>
              )}
            </div>
            <Button variant="outline" disabled={!supported || busy} onClick={() => void testPrint()}>
              <Printer className="h-4 w-4" /> Cetak halaman tes
            </Button>
            <p className="text-xs text-muted-foreground">
              Setelah halaman dimuat ulang, printer perlu dihubungkan lagi — cukup tekan Cetak struk dan pilih printernya.
              Printer Bluetooth lama (tanpa BLE) belum didukung; pakai dialog cetak browser.
            </p>
          </>
        )}

        <div className="flex justify-end">
          <Button onClick={onClose}>Selesai</Button>
        </div>
      </div>
    </Modal>
  );
}
