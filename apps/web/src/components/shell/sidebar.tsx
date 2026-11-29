"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BarChart3,
  Boxes,
  Calculator,
  CalendarClock,
  ChevronsLeft,
  ChevronsUpDown,
  HelpCircle,
  History,
  LayoutGrid,
  LogOut,
  Package,
  Percent,
  ReceiptText,
  Settings,
  Truck,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { getUser } from "@/lib/auth";
import { logout } from "@/lib/session";
import { useActiveOutlet, useOutletStore } from "@/lib/stores/outlet-store";
import { ShiftPanel } from "@/components/shell/shift-panel";
import { useBusinessSettings } from "@/lib/stores/settings-store";

const MANAGEMENT_ROLES = ["owner", "admin", "manager"];

interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  managementOnly?: boolean;
  /** Nama menu bila fitur meja nonaktif (halaman tetap dipakai untuk order yang ditahan). */
  labelWithoutTables?: string;
  badge?: "open-orders" | "low-stock";
  /** Hanya tampil bila salah satu fitur ini aktif. */
  features?: Array<"enable_bookings" | "enable_commission">;
  /** Kelompok menu: "main" = Menu Utama, "other" = Lainnya. */
  group: "main" | "other";
}

const NAV_ITEMS: NavItem[] = [
  { label: "Kasir (POS)", href: "/transactions", icon: Calculator, group: "main" },
  { label: "Riwayat", href: "/history", icon: History, group: "main" },
  {
    label: "Meja / Order",
    labelWithoutTables: "Hold Order",
    href: "/tables",
    icon: LayoutGrid,
    badge: "open-orders",
    group: "main",
  },
  { label: "Produk", href: "/catalog", icon: Package, managementOnly: true, group: "main" },
  { label: "Stok", href: "/stock", icon: Boxes, managementOnly: true, badge: "low-stock", group: "main" },
  { label: "Pelanggan", href: "/customers", icon: Users, managementOnly: true, group: "main" },
  { label: "Kas & Laci", href: "/cashdrawer", icon: Wallet, group: "main" },
  { label: "Laporan", href: "/reports", icon: BarChart3, managementOnly: true, group: "other" },
  { label: "Pengeluaran", href: "/expenses", icon: ReceiptText, managementOnly: true, group: "other" },
  { label: "Promo / Diskon", href: "/promotions", icon: Percent, managementOnly: true, group: "other" },
  {
    label: "Booking & Komisi",
    href: "/bookings",
    icon: CalendarClock,
    managementOnly: true,
    features: ["enable_bookings", "enable_commission"],
    group: "other",
  },
  { label: "Pembelian", href: "/purchases", icon: Truck, managementOnly: true, group: "other" },
  { label: "Pengaturan", href: "/settings", icon: Settings, managementOnly: true, group: "other" },
  { label: "Bantuan", href: "/help", icon: HelpCircle, group: "other" },
];

const NAV_GROUPS: Array<{ id: NavItem["group"]; label: string }> = [
  { id: "main", label: "Menu Utama" },
  { id: "other", label: "Lainnya" },
];

function navPath(href: string): string {
  return href.split("?")[0];
}

export function isNavActive(pathname: string, href: string): boolean {
  // Item ber-query (mis. tab riwayat) tidak dianggap aktif dari pathname saja.
  if (href.includes("?")) return false;
  const path = navPath(href);
  return path === "/transactions" ? pathname === path : pathname.startsWith(path);
}

// Animasi ciut/lebar: lebar sidebar, padding konten (layout), dan teks menu
// bergerak dengan durasi & kurva yang sama supaya terasa satu gerakan.
export const SIDEBAR_TRANSITION = "duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none";

/**
 * `compact` = rail ikon 64px. Bisa diciutkan/dilebarkan pengguna; bawaannya
 * rail di layar kasir supaya grid produk dapat ruang lebih di tablet.
 */
export function Sidebar({
  openOrdersCount,
  lowStockCount,
  compact = false,
  onToggleCompact,
}: {
  openOrdersCount?: number;
  lowStockCount?: number;
  compact?: boolean;
  onToggleCompact: () => void;
}) {
  return (
    // Kartu melayang (bukan panel menempel tepi) — jarak 12px dari tepi layar.
    <aside
      className={cn(
        "no-print fixed bottom-3 left-3 top-3 z-40 hidden transition-[width] lg:block",
        SIDEBAR_TRANSITION,
        compact ? "w-16" : "w-[228px]",
      )}
    >
      <div className="h-full overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
        <SidebarContent
          openOrdersCount={openOrdersCount}
          lowStockCount={lowStockCount}
          compact={compact}
          onToggleCompact={onToggleCompact}
        />
      </div>
    </aside>
  );
}

export function SidebarContent({
  openOrdersCount,
  lowStockCount,
  onNavigate,
  compact = false,
  onToggleCompact,
}: {
  openOrdersCount?: number;
  lowStockCount?: number;
  /** Diisi di drawer ponsel: tutup drawer saat pindah halaman. */
  onNavigate?: () => void;
  compact?: boolean;
  /** Desktop saja: baris "Ciutkan menu" di bawah daftar menu. */
  onToggleCompact?: () => void;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const user = getUser();
  const settings = useBusinessSettings();
  const canManage = !!user && MANAGEMENT_ROLES.includes(user.role);

  async function handleLogout() {
    await logout();
    router.replace("/login");
  }

  const items = NAV_ITEMS.filter((item) => !item.managementOnly || canManage)
    .filter((item) => !item.features || item.features.some((feature) => settings?.[feature]))
    .map((item) =>
      item.labelWithoutTables && settings && !settings.enable_tables ? { ...item, label: item.labelWithoutTables } : item,
    );

  function badgeFor(item: NavItem): number {
    if (item.badge === "low-stock") return settings?.low_stock_alert ? (lowStockCount ?? 0) : 0;
    if (item.badge === "open-orders") return openOrdersCount ?? 0;
    return 0;
  }

  // Teks yang memudar saat rail: ikon tidak berpindah posisi, hanya teks yang
  // hilang terpotong lebar sidebar.
  const fade = cn("whitespace-nowrap transition-opacity", SIDEBAR_TRANSITION, compact && "pointer-events-none opacity-0");

  return (
    // Lebar isi tetap 226px — saat rail, sisi kanan terpotong oleh kartu sidebar.
    <div className={cn("flex h-full flex-col bg-card text-muted-foreground", !onNavigate && "w-[226px]")}>
      {/* Logo + nama usaha. Logo di x=12 → tepat di tengah rail 64px. */}
      <div className="flex shrink-0 items-center gap-3 px-3 pb-5 pt-4">
        <span
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary text-base font-bold text-primary-foreground"
          title={compact ? "BisnisMu" : undefined}
        >
          B
        </span>
        <div className={cn("min-w-0 flex-1 leading-tight", fade)}>
          <p className="truncate text-sm font-semibold text-foreground">BisnisMu</p>
          {/* Desktop: pemilih outlet ada di topbar; drawer ponsel tetap menampilkannya. */}
          {onNavigate ? <OutletSwitcher /> : <p className="truncate text-xs">Point of Sale</p>}
        </div>
      </div>

      {/* Hanya daftar menu yang menggulung — shift & akun tetap terlihat. */}
      <nav
        className={cn(
          "scrollbar-slim flex min-h-32 flex-1 flex-col overflow-y-auto overflow-x-hidden overscroll-contain px-3 pb-2 [&>*]:shrink-0",
        )}
      >
        {NAV_GROUPS.map((group, groupIndex) => {
          const groupItems = items.filter((item) => item.group === group.id);
          if (groupItems.length === 0) return null;
          return (
            <div key={group.id} className={cn("flex flex-col gap-0.5", groupIndex > 0 && "mt-3")}>
              {/* Judul grup; saat rail berganti garis pemisah (grup pertama: kosong). */}
              <div className="relative h-7">
                <p className={cn("px-3 pt-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/80", fade)}>
                  {group.label}
                </p>
                {groupIndex > 0 && (
                  <span
                    aria-hidden
                    className={cn(
                      "absolute left-2 top-3 h-px w-6 bg-border transition-opacity",
                      SIDEBAR_TRANSITION,
                      compact ? "opacity-100" : "opacity-0",
                    )}
                  />
                )}
              </div>
              {groupItems.map((item) => {
                const active = isNavActive(pathname, item.href);
                const Icon = item.icon;
                const badge = badgeFor(item);
                return (
                  <Link
                    key={item.label}
                    href={item.href}
                    onClick={onNavigate}
                    aria-label={compact ? (badge ? `${item.label} (${badge})` : item.label) : undefined}
                    aria-current={active ? "page" : undefined}
                    title={compact ? item.label : undefined}
                    className={cn(
                      "relative flex h-10 items-center gap-3 rounded-xl px-[11px] text-sm font-medium transition-[background-color,color,width]",
                      SIDEBAR_TRANSITION,
                      compact ? "w-10" : "w-full",
                      active ? "bg-primary text-primary-foreground shadow-sm" : "hover:bg-muted hover:text-foreground",
                    )}
                  >
                    <Icon className="h-[18px] w-[18px] shrink-0" />
                    <span className={cn("flex-1 truncate", fade)}>{item.label}</span>
                    {!!badge &&
                      (compact ? (
                        <span
                          aria-hidden
                          className={cn(
                            "absolute -right-1 -top-1 flex h-4 min-w-[1rem] items-center justify-center rounded-full px-1 text-[10px] font-semibold ring-2 ring-card",
                            item.badge === "low-stock" ? "bg-warning text-background" : "bg-primary text-primary-foreground",
                          )}
                        >
                          {badge}
                        </span>
                      ) : (
                        <span
                          title={item.badge === "low-stock" ? `${badge} produk menipis/habis` : undefined}
                          className={cn(
                            "flex h-5 min-w-[1.25rem] items-center justify-center rounded-full px-1.5 text-xs font-semibold tabular-nums",
                            active
                              ? "bg-primary-foreground/20 text-primary-foreground"
                              : item.badge === "low-stock"
                                ? "bg-warning/15 text-warning"
                                : "bg-primary/10 text-primary",
                          )}
                        >
                          {badge}
                        </span>
                      ))}
                  </Link>
                );
              })}
            </div>
          );
        })}
      </nav>

      {/* Ciut/lebar: bentuk & ukuran sama dengan item menu (40px), posisinya
          tetap di kedua mode — ikon berputar, teks memudar bersama animasi lebar. */}
      {onToggleCompact && (
        <div className="shrink-0 px-3 pb-3">
          <button
            type="button"
            onClick={onToggleCompact}
            aria-label={compact ? "Lebarkan menu" : "Ciutkan menu"}
            aria-expanded={!compact}
            title={compact ? "Lebarkan menu" : undefined}
            className={cn(
              "flex h-10 items-center gap-3 rounded-xl border border-border px-[10px] text-sm font-medium transition-[background-color,color,width]",
              SIDEBAR_TRANSITION,
              compact ? "w-10" : "w-full",
              "hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            )}
          >
            <ChevronsLeft
              className={cn("h-[18px] w-[18px] shrink-0 transition-transform", SIDEBAR_TRANSITION, compact && "rotate-180")}
            />
            <span className={cn("flex-1 truncate text-left", fade)}>Ciutkan menu</span>
          </button>
        </div>
      )}

      {/* Kartu shift (status laci + buka/tutup) */}
      <ShiftPanel user={user} compact={compact} />

      {/* Akun: avatar di x=12 (tengah rail); nama & tombol keluar memudar saat rail. */}
      {user && (
        <div className="flex items-center gap-2.5 border-t border-border px-3 py-3">
          {compact ? (
            <button
              type="button"
              onClick={handleLogout}
              aria-label="Keluar"
              title={`${user.name} — Keluar`}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-colors hover:bg-muted hover:text-destructive"
            >
              <LogOut className="h-[18px] w-[18px]" />
            </button>
          ) : (
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
              {initials(user.name)}
            </span>
          )}
          <div className={cn("min-w-0 flex-1 leading-tight", fade)}>
            <p className="truncate text-sm font-semibold text-foreground">{user.name}</p>
            <p className="truncate text-xs">{ROLE_LABELS[user.role] ?? user.role}</p>
          </div>
          {!compact && (
            <button
              type="button"
              onClick={handleLogout}
              aria-label="Keluar"
              title="Keluar"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors hover:bg-muted hover:text-destructive"
            >
              <LogOut className="h-4 w-4" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export const ROLE_LABELS: Record<string, string> = {
  owner: "Pemilik",
  admin: "Admin",
  manager: "Manajer",
  cashier: "Kasir",
  staff: "Staf",
};

export function initials(name: string): string {
  return name
    .split(" ")
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
}

function OutletSwitcher() {
  const outlets = useOutletStore((s) => s.outlets);
  const setActiveOutlet = useOutletStore((s) => s.setActiveOutlet);
  const active = useActiveOutlet();

  if (outlets.length <= 1) {
    return <p className="truncate text-xs text-muted-foreground">{active?.name ?? "Outlet"}</p>;
  }

  return (
    <div className="relative">
      <select
        value={active?.id ?? ""}
        onChange={(e) => setActiveOutlet(e.target.value)}
        aria-label="Pilih outlet"
        className="w-full cursor-pointer appearance-none truncate bg-transparent pr-4 text-xs text-muted-foreground outline-none hover:text-foreground"
      >
        {outlets.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </select>
      <ChevronsUpDown className="pointer-events-none absolute right-0 top-1/2 h-3 w-3 -translate-y-1/2" />
    </div>
  );
}
