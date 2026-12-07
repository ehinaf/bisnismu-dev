import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import { Toaster } from "@/components/ui/toaster";
import { RegisterServiceWorker } from "@/components/pwa/register-sw";
import { uiScaleInitScript } from "@/lib/ui-scale";
import "./globals.css";

// Di-self-host saat build oleh next/font — tidak ada permintaan ke Google saat dipakai.
const sans = Plus_Jakarta_Sans({ subsets: ["latin"], variable: "--font-sans", display: "swap" });

export const metadata: Metadata = {
  title: "BisnisMu",
  description: "POS Universal untuk UMKM Indonesia",
  applicationName: "BisnisMu",
  // iPad/iPhone: "Tambahkan ke Layar Utama" membuka layar penuh.
  appleWebApp: { capable: true, title: "BisnisMu", statusBarStyle: "default" },
  icons: { apple: "/icons/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f8f8f9" },
    { media: "(prefers-color-scheme: dark)", color: "#09090b" },
  ],
};

// Set class `dark` sebelum React hydrate supaya tidak ada flash tema salah
// (baca preferensi tersimpan di localStorage, fallback ke prefers-color-scheme).
const themeInitScript = `
(function () {
  try {
    var stored = localStorage.getItem("bisnismu-theme");
    var isDark = stored ? stored === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
    document.documentElement.classList.toggle("dark", isDark);
    // Warna tema usaha yang terakhir dipakai di perangkat ini (lib/theme-colors.ts).
    var accent = localStorage.getItem("bisnismu-accent");
    if (accent) document.documentElement.setAttribute("data-accent", accent);
  } catch (e) {}
})();
`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" className={sans.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
        <script dangerouslySetInnerHTML={{ __html: uiScaleInitScript }} />
      </head>
      <body className="min-h-screen bg-background font-sans text-foreground antialiased">
        {children}
        <Toaster />
        <RegisterServiceWorker />
      </body>
    </html>
  );
}
