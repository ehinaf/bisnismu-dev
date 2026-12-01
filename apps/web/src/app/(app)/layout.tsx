"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { getToken } from "@/lib/auth";
import { currentPath, loginHref } from "@/lib/auth-redirect";
import { apiClient } from "@/lib/api-client";
import { useOutletStore } from "@/lib/stores/outlet-store";
import { useOpenOrdersCount } from "@/lib/hooks/use-open-orders-count";
import { useLowStockCount } from "@/lib/hooks/use-low-stock-count";
import { useSettingsStore } from "@/lib/stores/settings-store";
import { applyThemeColor } from "@/lib/theme-colors";
import { useSidebarStore } from "@/lib/stores/sidebar-store";
import { Sidebar, SIDEBAR_TRANSITION } from "@/components/shell/sidebar";
import { Topbar } from "@/components/shell/topbar";
import { MobileSidebar } from "@/components/shell/mobile-sidebar";
import { ConnectionBanner } from "@/components/shell/connection-banner";
import { cn } from "@/lib/utils";
import type { Outlet } from "@/lib/types";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  // Sidebar bisa diciutkan; kasir & halaman lain mengingat pilihannya sendiri
  // (bawaan kasir = rail ikon, karena grid produk butuh lebar di tablet).
  const sidebarContext = usePathname() === "/transactions" ? "pos" : "other";
  const compactNav = useSidebarStore((s) => s.collapsed[sidebarContext]);
  const toggleSidebar = useSidebarStore((s) => s.toggle);
  const [ready, setReady] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const setOutlets = useOutletStore((s) => s.setOutlets);
  const loadSettings = useSettingsStore((s) => s.load);
  const themeColor = useSettingsStore((s) => s.settings?.theme_color);
  const { count: openOrdersCount } = useOpenOrdersCount();
  const { count: lowStockCount } = useLowStockCount();

  // Belum dimuat → biarkan warna yang diingat perangkat.
  useEffect(() => {
    if (themeColor) applyThemeColor(themeColor);
  }, [themeColor]);

  useEffect(() => {
    if (!getToken()) {
      router.replace(loginHref({ next: currentPath() }));
      return;
    }
    setReady(true);
    void loadSettings();
    apiClient
      .get<Outlet[]>("/tenant/outlets")
      .then(setOutlets)
      .catch(() => {
        // Gagal memuat outlet tidak boleh memblokir seluruh app; halaman yang
        // membutuhkannya menampilkan error masing-masing.
      });
  }, [router, setOutlets, loadSettings]);

  if (!ready) return null;

  return (
    // Sidebar melayang 12px dari tepi: lebar + 12px; jarak ke konten dari padding halaman.
    <div
      className={cn(
        "min-h-screen transition-[padding] print:pl-0",
        SIDEBAR_TRANSITION,
        compactNav ? "lg:pl-[76px]" : "lg:pl-[268px]",
      )}
    >
      <Sidebar
        openOrdersCount={openOrdersCount}
        lowStockCount={lowStockCount}
        compact={compactNav}
        onToggleCompact={() => toggleSidebar(sidebarContext)}
      />
      <MobileSidebar
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        openOrdersCount={openOrdersCount}
        lowStockCount={lowStockCount}
      />
      <div className="flex min-h-screen flex-col">
        <Topbar onOpenMenu={() => setMenuOpen(true)} />
        <ConnectionBanner />
        <main className="flex flex-1 flex-col">{children}</main>
      </div>
    </div>
  );
}
