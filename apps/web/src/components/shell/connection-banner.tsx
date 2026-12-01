"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { WifiOff } from "lucide-react";
import { apiClient } from "@/lib/api-client";
import { useConnectionStore } from "@/lib/stores/connection-store";
import { toast } from "@/lib/stores/toast-store";

const RETRY_MS = 5000;

/**
 * Peringatan saat internet perangkat putus atau server tidak terjangkau.
 * Selama tampil, server dicek berkala; begitu tersambung lagi banner hilang
 * dan muncul toast. Keranjang kasir tersimpan di memori halaman — karena itu
 * pengguna diminta tidak memuat ulang selama terputus.
 */
export function ConnectionBanner() {
  const serverReachable = useConnectionStore((s) => s.serverReachable);
  const [deviceOnline, setDeviceOnline] = useState(true);
  const [checking, setChecking] = useState(false);
  const wasDown = useRef(false);
  const down = !deviceOnline || !serverReachable;

  useEffect(() => {
    setDeviceOnline(navigator.onLine);
    const update = () => setDeviceOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  const check = useCallback(async () => {
    setChecking(true);
    await apiClient.ping();
    setChecking(false);
  }, []);

  // Cek ulang berkala selama terputus; langsung cek saat perangkat online lagi.
  useEffect(() => {
    if (!down) return;
    if (deviceOnline) void check();
    const timer = setInterval(() => {
      if (navigator.onLine) void check();
    }, RETRY_MS);
    return () => clearInterval(timer);
  }, [down, deviceOnline, check]);

  useEffect(() => {
    if (down) wasDown.current = true;
    else if (wasDown.current) {
      wasDown.current = false;
      toast.success("Koneksi kembali tersambung.");
    }
  }, [down]);

  if (!down) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="sticky top-0 z-30 mx-3 mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-warning/40 bg-card px-4 py-3 text-sm shadow-sm print:hidden lg:mx-6"
    >
      <span className="flex min-w-0 flex-1 items-start gap-3">
        <WifiOff aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
        <span className="min-w-0">
          <span className="block font-semibold">
            {deviceOnline ? "Server BisnisMu tidak bisa dihubungi" : "Internet perangkat terputus"}
          </span>
          <span className="block text-muted-foreground">
            Transaksi belum bisa disimpan. Jangan muat ulang halaman — keranjang tetap aman. Setelah tersambung, tekan
            Simpan lagi; transaksi tidak akan tercatat ganda.
          </span>
        </span>
      </span>
      <button
        type="button"
        onClick={() => void check()}
        disabled={checking || !deviceOnline}
        className="shrink-0 rounded-lg border border-border px-3 py-1.5 font-medium hover:bg-muted disabled:opacity-50"
      >
        {checking ? "Memeriksa..." : "Coba sekarang"}
      </button>
    </div>
  );
}
