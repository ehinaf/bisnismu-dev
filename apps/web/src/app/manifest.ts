import type { MetadataRoute } from "next";

// Supaya bisa dipasang ke layar utama tablet/HP kasir: terbuka layar penuh
// tanpa bilah alamat browser. Warna mengikuti --primary (hsl 224 76% 48%).
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "BisnisMu — Kasir & Toko",
    short_name: "BisnisMu",
    description: "POS untuk UMKM: kasir, stok, dan laporan",
    lang: "id",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f8f8f9",
    theme_color: "#1d4fd7",
    categories: ["business", "finance", "productivity"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Kasir", url: "/transactions", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Riwayat transaksi", url: "/history", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
