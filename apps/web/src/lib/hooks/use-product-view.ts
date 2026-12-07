"use client";

import { useCallback, useSyncExternalStore } from "react";

// Tampilan katalog produk (kasir, meja, tambah item, pesanan): "grid" = kartu
// bergambar, "list" = baris ringkas (lebih banyak produk terlihat sekaligus).
// Disimpan per perangkat — tablet kasir dan laptop admin bisa beda pilihan.
export type ProductView = "grid" | "list";

const STORAGE_KEY = "bisnismu-product-view";
const listeners = new Set<() => void>();
// Cadangan bila localStorage tidak bisa dipakai (mode privat): tetap berlaku sampai muat ulang.
let memory: ProductView | null = null;

function read(): ProductView {
  if (memory) return memory;
  try {
    return localStorage.getItem(STORAGE_KEY) === "list" ? "list" : "grid";
  } catch {
    return "grid";
  }
}

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  // Tab/jendela lain mengganti pilihan → ikut berubah.
  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY) {
      memory = null;
      onChange();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onStorage);
  };
}

export function useProductView(): [ProductView, (view: ProductView) => void] {
  // Server & render pertama: "grid", lalu menyesuaikan pilihan tersimpan.
  const view = useSyncExternalStore(subscribe, read, () => "grid" as const);
  const setView = useCallback((next: ProductView) => {
    memory = next;
    try {
      if (next === "grid") localStorage.removeItem(STORAGE_KEY);
      else localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // mode privat — cukup di memori
    }
    listeners.forEach((l) => l());
  }, []);
  return [view, setView];
}
