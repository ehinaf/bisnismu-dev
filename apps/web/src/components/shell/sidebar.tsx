"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  Boxes,
  Calculator,
  CalendarClock,
  ChevronsLeft,
  ClipboardList,
  FileText,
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
  PackageCheck,
  LayoutDashboard,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { getUser } from "@/lib/auth";
import { useActiveOutlet, useOutletStore } from "@/lib/stores/outlet-store";
import { useBusinessSettings } from "@/lib/stores/settings-store";
import { useCashdrawer } from "@/lib/hooks/use-cashdrawer";
import { PERMISSIONS, usePermissions } from "@/lib/hooks/use-permissions";
import {
  CloseShiftDialog,
  OpenShiftDialog,
} from "@/components/shell/shift-dialogs";
import { Kbd } from "@/components/ui/kbd";
import { Tooltip } from "@/components/ui/tooltip";
import { Select } from "@/components/ui/select";
import { toast } from "@/lib/stores/toast-store";
import { LogoutDialog } from "@/components/shell/logout-dialog";
import { BrandMark } from "@/components/brand/brand-mark";

const MANAGEMENT_ROLES = ["owner", "admin", "manager"];

type NavGroupId = "home" | "sales" | "business" | "reports" | "other";

interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  managementOnly?: boolean;
  /** Nama menu bila fitur meja nonaktif (halaman tetap dipakai untuk order yang ditahan). */
  labelWithoutTables?: string;
  badge?: "open-orders" | "low-stock";
  /** Hanya tampil bila salah satu fitur ini aktif. */
  features?: Array<"enable_bookings" | "enable_commission" | "enable_preorders">;
  /** Kasir ikut memakai menu manajemen ini, bila fiturnya aktif. */
  cashier?: { label: string; feature: "enable_bookings"; group: NavGroupId };
  /** Hanya untuk kasir/staf yang punya izin ini (manajemen memakai menu lengkapnya). */
  staffPermission?: string;
  /** Tidak tampil untuk peran staf (dapur, pengerja). */
  hideForStaff?: boolean;
  group: NavGroupId;
}

// Dikelompokkan menurut pekerjaan: jualan harian, mengelola usaha, melihat
// angka, lalu pengaturan/bantuan.
const NAV_ITEMS: NavItem[] = [
  { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard, managementOnly: true, group: "home" },
  {
    label: "Kasir (POS)",
    href: "/transactions",
    icon: Calculator,
    group: "sales",
  },
  {
    label: "Meja / Order",
    labelWithoutTables: "Hold Order",
    href: "/tables",
    icon: LayoutGrid,
    badge: "open-orders",
    group: "sales",
  },
  // Pesanan jauh hari (catering, kue) — kasir mencatat, staf dapur melihat.
  { label: "Pesanan", href: "/preorders", icon: ClipboardList, features: ["enable_preorders"], group: "sales" },
  { label: "Riwayat", href: "/history", icon: History, group: "sales" },
  // Invoice A4 (satu atau gabungan beberapa transaksi) untuk instansi / pelanggan tempo.
  { label: "Faktur", href: "/invoices", icon: FileText, hideForStaff: true, group: "sales" },
  { label: "Kas & Laci", href: "/cashdrawer", icon: Wallet, group: "sales" },
  // Kasir ber-izin mencatat kiriman supplier; manajemen memakai menu Pembelian.
  { label: "Terima Barang", href: "/receiving", icon: PackageCheck, staffPermission: PERMISSIONS.RECEIVE_PURCHASE, group: "sales" },
  {
    label: "Produk",
    href: "/catalog",
    icon: Package,
    managementOnly: true,
    group: "business",
  },
  {
    label: "Stok",
    href: "/stock",
    icon: Boxes,
    managementOnly: true,
    badge: "low-stock",
    group: "business",
  },
  {
    label: "Pelanggan",
    href: "/customers",
    icon: Users,
    managementOnly: true,
    group: "business",
  },
  {
    label: "Promo / Diskon",
    href: "/promotions",
    icon: Percent,
    managementOnly: true,
    group: "business",
  },
  {
    label: "Pembelian",
    href: "/purchases",
    icon: Truck,
    managementOnly: true,
    group: "business",
  },
  {
    label: "Laporan",
    href: "/reports",
    icon: BarChart3,
    managementOnly: true,
    group: "reports",
  },
  {
    label: "Pengeluaran",
    href: "/expenses",
    icon: ReceiptText,
    managementOnly: true,
    group: "reports",
  },
  {
    label: "Booking & Komisi",
    href: "/bookings",
    icon: CalendarClock,
    managementOnly: true,
    features: ["enable_bookings", "enable_commission"],
    // Kasir hanya mengurus jadwal; komisi tetap milik manajemen.
    cashier: { label: "Booking", feature: "enable_bookings", group: "sales" },
    group: "reports",
  },
  {
    label: "Pengaturan",
    href: "/settings",
    icon: Settings,
    managementOnly: true,
    group: "other",
  },
  { label: "Bantuan", href: "/help", icon: HelpCircle, group: "other" },
];

const NAV_GROUPS: Array<{ id: NavGroupId; label: string; hideTitle?: boolean }> = [
  // Dashboard berdiri sendiri di paling atas, tanpa judul grup.
  { id: "home", label: "Ringkasan", hideTitle: true },
  { id: "sales", label: "Penjualan" },
  { id: "business", label: "Bisnis" },
  { id: "reports", label: "Laporan & Keuangan" },
  { id: "other", label: "Lainnya" },
];

function navPath(href: string): string {
  return href.split("?")[0];
}

export function isNavActive(pathname: string, href: string): boolean {
  // Item ber-query (mis. tab riwayat) tidak dianggap aktif dari pathname saja.
  if (href.includes("?")) return false;
  const path = navPath(href);
  return path === "/transactions"
    ? pathname === path
    : pathname.startsWith(path);
}

// Animasi ciut/lebar: lebar sidebar, padding konten (layout), dan teks menu
// bergerak dengan durasi & kurva yang sama supaya terasa satu gerakan.
export const SIDEBAR_TRANSITION =
  "duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none";

/**
 * `compact` = rail ikon 64px. Bisa diciutkan/dilebarkan pengguna (tombol di
 * bawah menu atau tombol "["); bawaannya rail di layar kasir.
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
  // Pintasan "[" — selama tidak sedang mengetik & tidak ada dialog terbuka.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== "[" || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (
        t &&
        (t.isContentEditable ||
          ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName))
      )
        return;
      if (document.querySelector("[role=dialog]")) return;
      e.preventDefault();
      onToggleCompact();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onToggleCompact]);

  return (
    // Kartu melayang (bukan panel menempel tepi) — jarak 12px dari tepi layar.
    <aside
      aria-label="Menu utama"
      className={cn(
        "no-print fixed bottom-3 left-3 top-3 z-40 hidden transition-[width] lg:block",
        SIDEBAR_TRANSITION,
        compact ? "w-16" : "w-[256px]",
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
  const user = getUser();
  const settings = useBusinessSettings();
  const canManage = !!user && MANAGEMENT_ROLES.includes(user.role);

  // Bayangan pudar di bawah daftar menu bila masih ada menu di bawahnya.
  const navRef = useRef<HTMLElement>(null);
  const [moreBelow, setMoreBelow] = useState(false);
  const measure = useCallback(() => {
    const el = navRef.current;
    if (el) setMoreBelow(el.scrollTop + el.clientHeight < el.scrollHeight - 4);
  }, []);
  useEffect(() => {
    const el = navRef.current;
    if (!el) return;
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [measure, compact]);

  const permissions = usePermissions();
  const items = NAV_ITEMS.flatMap((item) => {
    if (item.staffPermission) return !canManage && permissions?.includes(item.staffPermission) ? [item] : [];
    if (item.hideForStaff && user?.role === "staff") return [];
    if (!item.managementOnly || canManage) return [item];
    if (user?.role !== "cashier" || !item.cashier || !settings?.[item.cashier.feature]) return [];
    return [{ ...item, label: item.cashier.label, group: item.cashier.group }];
  })
    .filter(
      (item) =>
        !item.features || item.features.some((feature) => settings?.[feature]),
    )
    .map((item) =>
      item.labelWithoutTables && settings && !settings.enable_tables
        ? { ...item, label: item.labelWithoutTables }
        : item,
    );

  function badgeFor(item: NavItem): number {
    if (item.badge === "low-stock")
      return settings?.low_stock_alert ? (lowStockCount ?? 0) : 0;
    if (item.badge === "open-orders") return openOrdersCount ?? 0;
    return 0;
  }

  // Teks yang memudar saat rail: ikon tidak berpindah posisi, hanya teks yang
  // hilang terpotong lebar sidebar.
  const fade = cn(
    "whitespace-nowrap transition-opacity",
    SIDEBAR_TRANSITION,
    compact && "pointer-events-none opacity-0",
  );

  return (
    // Lebar isi tetap 254px — saat rail, sisi kanan terpotong oleh kartu sidebar.
    <div
      className={cn(
        "flex h-full flex-col bg-card text-muted-foreground",
        !onNavigate && "w-[254px]",
      )}
    >
      {/* Logo + nama. Logo di x=12 → tepat di tengah rail 64px. */}
      <div className="flex shrink-0 items-center gap-3 px-3 pb-2 pt-4 [@media(max-height:930px)]:pb-1 [@media(max-height:930px)]:pt-3">
        <Tooltip
          content={compact ? "BisnisMu · Point of Sale" : null}
          side="right"
          offset={18}
        >
          <span className="flex h-10 w-10 shrink-0 rounded-xl shadow-md shadow-primary/25">
            <BrandMark className="h-10 w-10" />
          </span>
        </Tooltip>
        <div className={cn("min-w-0 flex-1 leading-tight", fade)}>
          <p className="truncate text-[15px] font-bold tracking-tight text-foreground">
            BisnisMu
          </p>
          {/* Desktop: pemilih outlet ada di topbar; drawer ponsel tetap menampilkannya. */}
          {onNavigate ? (
            <OutletSwitcher />
          ) : (
            <p className="truncate text-xs">Point of Sale</p>
          )}
        </div>
      </div>

      {/* Hanya daftar menu yang menggulung — tombol ciut & akun tetap terlihat. */}
      <div className="relative min-h-0 flex-1">
        <nav
          ref={navRef}
          onScroll={measure}
          className="scrollbar-none flex h-full flex-col overflow-y-auto overflow-x-hidden overscroll-contain px-3 pb-2 [&>*]:shrink-0"
        >
          {NAV_GROUPS.map((group, groupIndex) => {
            const groupItems = items.filter((item) => item.group === group.id);
            if (groupItems.length === 0) return null;
            return (
              <div
                key={group.id}
                role="group"
                aria-label={group.label}
                className={cn(
                  "flex flex-col gap-px [@media(max-height:930px)]:gap-0",
                  groupIndex > 0 && "mt-1.5 [@media(max-height:930px)]:mt-0.5",
                )}
              >
                {/* Judul grup; saat rail berganti garis pemisah. */}
                {!group.hideTitle && <div
                  className={cn(
                    "relative flex items-end transition-[height]",
                    SIDEBAR_TRANSITION,
                    // Rail: judul grup tak terlihat → cukup ruang untuk garis pemisah.
                    compact
                      ? "h-3"
                      : "h-7 pb-1 [@media(max-height:930px)]:h-6 [@media(max-height:930px)]:pb-0.5",
                  )}
                >
                  <p
                    className={cn(
                      "px-3 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted-foreground/70",
                      fade,
                    )}
                  >
                    {group.label}
                  </p>
                  <span
                    aria-hidden
                    className={cn(
                      "absolute left-2 top-1/2 h-px w-6 bg-border transition-opacity",
                      SIDEBAR_TRANSITION,
                      compact && groupIndex > 0 ? "opacity-100" : "opacity-0",
                    )}
                  />
                </div>}
                {groupItems.map((item) => (
                  <NavLink
                    key={item.label}
                    item={item}
                    active={isNavActive(pathname, item.href)}
                    badge={badgeFor(item)}
                    compact={compact}
                    fade={fade}
                    onNavigate={onNavigate}
                  />
                ))}
              </div>
            );
          })}
        </nav>
        <div
          aria-hidden
          className={cn(
            "pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-card to-transparent transition-opacity",
            moreBelow ? "opacity-100" : "opacity-0",
          )}
        />
      </div>

      {/* Ciut/lebar: bentuk & ukuran sama dengan item menu, posisinya tetap di
          kedua mode — ikon berputar, teks memudar bersama animasi lebar. */}
      {onToggleCompact && (
        <div className="shrink-0 border-t border-border px-3 py-2 [@media(max-height:930px)]:py-1.5">
          <Tooltip
            content={compact ? "Lebarkan menu" : null}
            side="right"
            offset={18}
            className="flex"
            shortcut="["
          >
            <button
              type="button"
              onClick={onToggleCompact}
              aria-label={compact ? "Lebarkan menu" : "Ciutkan menu"}
              aria-expanded={!compact}
              className={cn(
                "flex h-10 items-center gap-3 rounded-xl px-[11px] text-sm font-medium transition-[background-color,color,width] [@media(max-height:930px)]:h-9",
                SIDEBAR_TRANSITION,
                compact ? "w-10" : "w-full",
                "hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              )}
            >
              <ChevronsLeft
                className={cn(
                  "h-[18px] w-[18px] shrink-0 transition-transform",
                  SIDEBAR_TRANSITION,
                  compact && "rotate-180",
                )}
              />
              <span className={cn("flex-1 truncate text-left", fade)}>
                Ciutkan menu
              </span>
              <Kbd className={cn("bg-card", fade)}>[</Kbd>
            </button>
          </Tooltip>
        </div>
      )}

      {user && (
        <AccountCard
          name={user.name}
          role={user.role}
          compact={compact}
          fade={fade}
        />
      )}
    </div>
  );
}

// Satu item menu. Warna: aktif = biru solid + cahaya lembut; hover = tint biru.
function NavLink({
  item,
  active,
  badge,
  compact,
  fade,
  onNavigate,
}: {
  item: NavItem;
  active: boolean;
  badge: number;
  compact: boolean;
  fade: string;
  onNavigate?: () => void;
}) {
  const Icon = item.icon;
  return (
    <Tooltip
      content={compact ? item.label : null}
      side="right"
      offset={18}
      className="flex"
      count={badge || undefined}
    >
      <Link
        href={item.href}
        onClick={onNavigate}
        aria-label={
          compact
            ? badge
              ? `${item.label} (${badge})`
              : item.label
            : undefined
        }
        aria-current={active ? "page" : undefined}
        className={cn(
          "group/nav relative flex h-9 shrink-0 items-center [@media(max-height:930px)]:h-[1.875rem] gap-3 rounded-xl px-[11px] text-sm font-medium transition-[background-color,color,width,box-shadow]",
          SIDEBAR_TRANSITION,
          compact ? "w-10" : "w-full",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          active
            ? "bg-primary text-primary-foreground shadow-md shadow-primary/25"
            : "text-muted-foreground hover:bg-primary/5 hover:text-foreground",
        )}
      >
        <Icon
          className={cn(
            "h-[18px] w-[18px] shrink-0 transition-colors",
            !active && "text-muted-foreground/80 group-hover/nav:text-primary",
          )}
        />
        <span className={cn("flex-1 truncate", fade)}>{item.label}</span>
        {!!badge &&
          (compact ? (
            <span
              aria-hidden
              className={cn(
                "absolute -right-1 -top-1 flex h-4 min-w-[1rem] items-center justify-center rounded-full px-1 text-[10px] font-semibold ring-2 ring-card",
                item.badge === "low-stock"
                  ? "bg-warning text-background"
                  : "bg-primary text-primary-foreground",
              )}
            >
              {badge}
            </span>
          ) : (
            <span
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
    </Tooltip>
  );
}

// Kartu akun di dasar sidebar: avatar (titik status shift), nama, status shift
// + aksi buka/tutup, dan keluar. Saat rail: tombol laci (titik status) + keluar.
function AccountCard({
  name,
  role,
  compact,
  fade,
}: {
  name: string;
  role: string;
  compact: boolean;
  fade: string;
}) {
  const { session } = useCashdrawer();
  const [dialog, setDialog] = useState<"open" | "close" | "logout" | null>(
    null,
  );
  const onLogout = () => setDialog("logout");
  const isOpen = session?.status === "open";
  const openedTime = isOpen
    ? new Date(session.opened_at).toLocaleTimeString("id-ID", {
        hour: "2-digit",
        minute: "2-digit",
      })
    : null;
  const shiftLabel = isOpen ? "Tutup shift" : "Buka shift";

  const dialogs = (
    <>
      <OpenShiftDialog
        open={dialog === "open"}
        onClose={() => setDialog(null)}
      />
      <CloseShiftDialog
        open={dialog === "close"}
        onClose={() => setDialog(null)}
      />
      <LogoutDialog
        open={dialog === "logout"}
        onClose={() => setDialog(null)}
        onCloseShift={() => setDialog("close")}
      />
    </>
  );

  if (compact) {
    return (
      <div className="flex shrink-0 flex-col gap-1 border-t border-border px-3 py-2">
        <Tooltip
          content={
            isOpen
              ? `Shift sejak ${openedTime} — klik untuk tutup shift`
              : "Shift belum dibuka — klik untuk buka shift"
          }
          side="right"
          offset={18}
          className="flex"
        >
          <button
            type="button"
            onClick={() => setDialog(isOpen ? "close" : "open")}
            aria-label={shiftLabel}
            className="relative flex h-10 w-10 items-center justify-center rounded-xl transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Wallet className="h-[18px] w-[18px]" />
            <span
              className={cn(
                "absolute right-1.5 top-1.5 h-2.5 w-2.5 rounded-full ring-2 ring-card",
                isOpen ? "bg-success" : "bg-warning",
              )}
            />
          </button>
        </Tooltip>
        <Tooltip
          content={`Keluar (${name})`}
          side="right"
          offset={18}
          className="flex"
        >
          <button
            type="button"
            onClick={onLogout}
            aria-label="Keluar"
            className="flex h-10 w-10 items-center justify-center rounded-xl transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <LogOut className="h-[18px] w-[18px]" />
          </button>
        </Tooltip>
        {dialogs}
      </div>
    );
  }

  return (
    <div className="shrink-0 border-t border-border p-2.5 [@media(max-height:930px)]:p-2">
      <div className="flex items-center gap-2.5 rounded-xl bg-muted/60 p-2">
        <Tooltip
          content={
            isOpen ? `Shift berjalan sejak ${openedTime}` : "Shift belum dibuka"
          }
          className="shrink-0"
        >
          <span className="relative">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-primary">
              {initials(name)}
            </span>
            <span
              aria-hidden
              className={cn(
                "absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full ring-2 ring-muted",
                isOpen ? "bg-success" : "bg-warning",
              )}
            />
          </span>
        </Tooltip>
        <div className={cn("min-w-0 flex-1 leading-tight", fade)}>
          <p className="truncate text-sm font-semibold text-foreground">
            {name}
          </p>
          <p className="mt-0.5 flex items-center gap-1 truncate text-xs">
            <span className="truncate">
              {isOpen ? `Shift ${openedTime}` : (ROLE_LABELS[role] ?? role)}
            </span>
            <span aria-hidden>·</span>
            <button
              type="button"
              onClick={() => setDialog(isOpen ? "close" : "open")}
              className={cn(
                "shrink-0 rounded font-semibold underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                isOpen ? "text-destructive" : "text-primary",
              )}
            >
              {shiftLabel}
            </button>
          </p>
        </div>
        <Tooltip content="Keluar" className="shrink-0">
          <button
            type="button"
            onClick={onLogout}
            aria-label="Keluar"
            className="flex h-8 w-8 items-center justify-center rounded-lg transition-colors hover:bg-card hover:text-destructive"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </Tooltip>
      </div>
      {dialogs}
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
    return (
      <p className="truncate text-xs text-muted-foreground">
        {active?.name ?? "Outlet"}
      </p>
    );
  }

  return (
    // pr-9: memberi ruang untuk tombol tutup drawer di kanan atas.
    <div className="mt-1 pr-9">
      <Select
        value={active?.id ?? ""}
        onChange={(e) => {
          setActiveOutlet(e.target.value);
          const next = outlets.find((o) => o.id === e.target.value);
          if (next) toast.success(`Outlet aktif: ${next.name}`);
        }}
        aria-label="Pilih outlet"
        className="h-8 px-2 text-xs"
      >
        {outlets.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </Select>
    </div>
  );
}
