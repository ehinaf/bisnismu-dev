import { create } from "zustand";

const SIDEBAR_KEY = "bisnismu-sidebar";

/** "pos" = layar kasir, "other" = halaman lain — masing-masing ingat pilihannya. */
export type SidebarContext = "pos" | "other";

interface SidebarState {
  collapsed: Record<SidebarContext, boolean>;
  toggle: (context: SidebarContext) => void;
}

// Bawaan: kasir memakai rail ikon (grid produk butuh lebar di tablet), halaman lain lebar.
const DEFAULTS: Record<SidebarContext, boolean> = { pos: true, other: false };

function load(): Record<SidebarContext, boolean> {
  if (typeof window === "undefined") return DEFAULTS;
  try {
    const saved = JSON.parse(localStorage.getItem(SIDEBAR_KEY) ?? "null") as Partial<Record<SidebarContext, unknown>> | null;
    return {
      pos: typeof saved?.pos === "boolean" ? saved.pos : DEFAULTS.pos,
      other: typeof saved?.other === "boolean" ? saved.other : DEFAULTS.other,
    };
  } catch {
    return DEFAULTS;
  }
}

export const useSidebarStore = create<SidebarState>((set) => ({
  collapsed: load(),
  toggle: (context) =>
    set((state) => {
      const collapsed = { ...state.collapsed, [context]: !state.collapsed[context] };
      try {
        localStorage.setItem(SIDEBAR_KEY, JSON.stringify(collapsed));
      } catch {
        // Penyimpanan diblokir (mode privat) — pilihan tetap berlaku sampai muat ulang.
      }
      return { collapsed };
    }),
}));
