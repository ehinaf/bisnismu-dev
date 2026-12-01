"use client";

import { useEffect } from "react";

// Di dev, service worker yang meng-cache /_next/static bentrok dengan hot reload —
// hanya aktif di build produksi (atau dipaksa NEXT_PUBLIC_ENABLE_SW=1 untuk uji).
const ENABLED = process.env.NODE_ENV === "production" || process.env.NEXT_PUBLIC_ENABLE_SW === "1";

/** Mendaftarkan /sw.js (aplikasi bisa dipasang & ada halaman offline). */
export function RegisterServiceWorker() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    if (!ENABLED) {
      // Bersihkan pendaftaran lama dari uji sebelumnya supaya dev tidak memakai cache basi.
      void navigator.serviceWorker.getRegistrations().then((regs) => regs.forEach((r) => void r.unregister()));
      return;
    }
    const register = () => {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
        // Tanpa service worker aplikasi tetap jalan normal; cukup diabaikan.
      });
    };
    if (document.readyState === "complete") register();
    else window.addEventListener("load", register, { once: true });
  }, []);
  return null;
}
