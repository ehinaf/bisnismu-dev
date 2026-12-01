"use client";

import { useCallback, useEffect } from "react";
import { buildReceipt } from "@/lib/printer/escpos";
import { connectPrinter, hasPrinter, printBytes, PrinterError, usePrinterStore } from "@/lib/printer/bluetooth";
import { usePrinterPreferences } from "@/lib/printer/preferences";
import { toast } from "@/lib/stores/toast-store";
import type { PublicReceipt } from "@/lib/types";

/**
 * Cetak struk sesuai pilihan perangkat: dialog cetak browser, atau langsung
 * ke printer Bluetooth. `print({ auto: true })` = dipicu otomatis setelah
 * bayar (tanpa ketukan): printer yang belum dipilih tidak bisa disambungkan,
 * jadi kasir diminta menekan Cetak.
 */
export function usePrintReceipt(receipt: PublicReceipt | null) {
  const prefs = usePrinterPreferences();
  const status = usePrinterStore((s) => s.status);

  useEffect(() => {
    prefs.load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const print = useCallback(
    async ({ auto = false }: { auto?: boolean } = {}) => {
      const mode = usePrinterPreferences.getState().mode;
      if (mode === "browser" || !receipt) {
        window.print();
        return;
      }
      try {
        if (!hasPrinter()) {
          if (auto) {
            toast.info("Printer Bluetooth belum terhubung. Tekan Cetak struk untuk menghubungkan.");
            return;
          }
          await connectPrinter();
        }
        await printBytes(buildReceipt(receipt, usePrinterPreferences.getState().paper));
        toast.success("Struk dikirim ke printer.");
      } catch (err) {
        toast.error(err instanceof PrinterError ? err.message : "Gagal mencetak struk.");
      }
    },
    [receipt],
  );

  return { print, mode: prefs.mode, status, busy: status === "connecting" || status === "printing" };
}
