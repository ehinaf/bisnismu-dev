import { create } from "zustand";
import type { PaperWidth } from "@/lib/printer/escpos";

/**
 * Cara cetak struk — disimpan per perangkat (tablet kasir A bisa pakai
 * printer Bluetooth, laptop admin tetap dialog cetak browser).
 */
export type PrintMode = "browser" | "bluetooth";

interface PrinterPreferences {
  mode: PrintMode;
  paper: PaperWidth;
}

const KEY = "bisnismu-printer";
const DEFAULTS: PrinterPreferences = { mode: "browser", paper: 58 };

function read(): PrinterPreferences {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULTS;
    const parsed = JSON.parse(raw) as Partial<PrinterPreferences>;
    return {
      mode: parsed.mode === "bluetooth" ? "bluetooth" : "browser",
      paper: parsed.paper === 80 ? 80 : 58,
    };
  } catch {
    return DEFAULTS;
  }
}

interface PreferenceState extends PrinterPreferences {
  loaded: boolean;
  load: () => void;
  update: (patch: Partial<PrinterPreferences>) => void;
}

export const usePrinterPreferences = create<PreferenceState>((set, get) => ({
  ...DEFAULTS,
  loaded: false,
  load: () => {
    if (!get().loaded) set({ ...read(), loaded: true });
  },
  update: (patch) => {
    const next = { mode: get().mode, paper: get().paper, ...patch };
    set(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // Penyimpanan diblokir (mode privat): pilihan berlaku sampai halaman ditutup.
    }
  },
}));
