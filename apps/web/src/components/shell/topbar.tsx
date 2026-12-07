"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  CalendarDays,
  Check,
  ChevronDown,
  HelpCircle,
  KeyRound,
  Printer,
  LogOut,
  Menu,
  Settings,
  Store,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { getUser } from "@/lib/auth";
import { ThemeToggle } from "@/components/theme-toggle";
import { DrawerStatusPill } from "@/components/shell/drawer-status-pill";
import { useBusinessSettings } from "@/lib/stores/settings-store";
import { useActiveOutlet, useOutletStore } from "@/lib/stores/outlet-store";
import { initials, ROLE_LABELS } from "@/components/shell/sidebar";
import { toast } from "@/lib/stores/toast-store";
import { LogoutDialog } from "@/components/shell/logout-dialog";
import { ChangePasswordDialog } from "@/components/shell/change-password-dialog";
import { PrinterDialog } from "@/components/receipt/printer-dialog";
import { CloseShiftDialog } from "@/components/shell/shift-dialogs";
import { Tooltip } from "@/components/ui/tooltip";
import { getUiScale, setUiScale, UI_SCALES, type UiScale } from "@/lib/ui-scale";
import { helpHrefFor } from "@/lib/help";

// Desktop: topbar tanpa latar — elemen berupa "pil" putih melayang di atas latar app.
const PILL =
  "flex h-10 items-center gap-2 rounded-full border border-border bg-card px-4 text-sm shadow-sm";

const PAGE_TITLES: Array<{ prefix: string; title: string; subtitle?: string }> =
  [
    { prefix: "/dashboard", title: "Dashboard" },
    {
      prefix: "/transactions",
      title: "Transaksi Penjualan",
      subtitle: "Kasir",
    },
    { prefix: "/checkout", title: "Pembayaran", subtitle: "Kasir" },
    { prefix: "/history", title: "Riwayat Transaksi" },
    { prefix: "/invoices", title: "Faktur" },
    { prefix: "/tables", title: "Meja / Order" },
    { prefix: "/catalog", title: "Produk" },
    { prefix: "/stock", title: "Stok" },
    { prefix: "/customers", title: "Pelanggan" },
    { prefix: "/cashdrawer", title: "Kas & Laci" },
    { prefix: "/reports", title: "Laporan" },
    { prefix: "/expenses", title: "Pengeluaran" },
    { prefix: "/promotions", title: "Promo / Diskon" },
    { prefix: "/purchases", title: "Pembelian" },
    { prefix: "/receiving", title: "Terima Barang" },
    { prefix: "/bookings", title: "Booking & Komisi" },
    { prefix: "/settings", title: "Pengaturan" },
    { prefix: "/help", title: "Bantuan" },
    { prefix: "/receipt", title: "Struk" },
  ];

export function Topbar({ onOpenMenu }: { onOpenMenu: () => void }) {
  const pathname = usePathname();
  const settings = useBusinessSettings();
  const found = PAGE_TITLES.find((p) => pathname.startsWith(p.prefix));
  // Tanpa fitur meja, /tables hanya berisi order yang ditahan (F8).
  // Kasir hanya melihat jadwal di /bookings, tanpa tab komisi.
  const renamed =
    found?.prefix === "/tables" && settings && !settings.enable_tables
      ? "Hold Order"
      : found?.prefix === "/bookings" && getUser()?.role === "cashier"
        ? "Booking"
        : null;
  const page = found && renamed ? { ...found, title: renamed } : found;

  return (
    // Ponsel: bar menempel atas. Desktop: tidak menempel, tinggi 3.25rem (pil 40px + 12px atas).
    <header className="no-print sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-border bg-card px-3 min-[360px]:px-4 lg:static lg:h-[3.25rem] lg:items-end lg:border-0 lg:bg-transparent lg:px-3">
      <button
        type="button"
        onClick={onOpenMenu}
        aria-label="Buka menu"
        className="rounded-lg p-2 text-muted-foreground hover:bg-accent hover:text-accent-foreground lg:hidden"
      >
        <Menu className="h-5 w-5" />
      </button>

      {/* Di desktop judul ada di halaman (PageHeader) — topbar tidak mengulanginya. */}
      <div className="min-w-0 leading-tight lg:hidden">
        <h1 className="truncate text-sm font-semibold sm:text-base">
          {page?.title ?? "BisnisMu"}
        </h1>
        {page?.subtitle && (
          <p className="text-xs text-muted-foreground">{page.subtitle}</p>
        )}
      </div>

      <DrawerStatusPill className="hidden sm:inline-flex lg:h-10 lg:gap-2 lg:border lg:border-border lg:bg-card lg:px-4 lg:text-sm lg:shadow-sm" />

      <div className="flex-1" />

      {/* min-w-0: nama outlet yang panjang terpotong, bukan mendorong avatar keluar layar. */}
      <div className="flex min-w-0 items-center gap-1 lg:gap-2">
        <OutletPill />
        <LiveClock />
        <HelpButton pathname={pathname} />
        <ThemeToggle className="lg:h-10 lg:w-10 lg:rounded-full lg:border lg:border-border lg:bg-card lg:shadow-sm" />
        <UserMenu />
      </div>
    </header>
  );
}

/** "?" membuka Bantuan langsung di topik halaman yang sedang dipakai. */
function HelpButton({ pathname }: { pathname: string }) {
  if (pathname.startsWith("/help")) return null;
  return (
    <Tooltip content="Bantuan untuk halaman ini" side="bottom">
      <Link
        href={helpHrefFor(pathname)}
        aria-label="Bantuan untuk halaman ini"
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:rounded-full lg:border lg:border-border lg:bg-card lg:shadow-sm"
      >
        <HelpCircle aria-hidden className="h-5 w-5" />
      </Link>
    </Tooltip>
  );
}

function LiveClock() {
  const [now, setNow] = useState<Date | null>(null);

  // Jam dirender hanya di client untuk menghindari hydration mismatch.
  useEffect(() => {
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(timer);
  }, []);

  if (!now) return null;

  const date = now.toLocaleDateString("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  // Laptop 1024–1279px: konten di samping sidebar sempit, tanggal dipendekkan.
  const shortDate = now.toLocaleDateString("id-ID", { day: "numeric", month: "short" });
  const time = now.toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
  });
  return (
    <p className={cn(PILL, "hidden shrink-0 whitespace-nowrap font-medium lg:flex")}>
      <CalendarDays className="h-4 w-4 text-primary" />
      <span className="xl:hidden">{shortDate}</span>
      <span className="hidden xl:inline">{date}</span>{" "}
      <span className="text-muted-foreground">•</span> {time}
    </p>
  );
}

// Pemilih outlet aktif: pil berisi ikon toko + label "Outlet" + nama, membuka
// panel daftar outlet (nama, alamat, centang pada yang aktif). Satu outlet pun
// tetap bisa dibuka — menampilkan info outlet & tautan kelola untuk manajemen.
// Keyboard: Enter/Spasi/↓ membuka, ↑↓ pindah, Escape/Tab menutup.
function OutletPill() {
  const router = useRouter();
  const outlets = useOutletStore((s) => s.outlets);
  const setActiveOutlet = useOutletStore((s) => s.setActiveOutlet);
  const active = useActiveOutlet();
  const user = getUser();
  const canManage = !!user && ["owner", "admin", "manager"].includes(user.role);
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const panelId = useId();

  const list = outlets.filter((o) => o.is_active || o.id === active?.id);

  useEffect(() => {
    if (!open) return;
    (
      panelRef.current?.querySelector<HTMLElement>("[aria-checked=true]") ??
      panelRef.current?.querySelector<HTMLElement>(
        "[role=menuitemradio],[role=menuitem]",
      )
    )?.focus();
    function onDown(e: MouseEvent) {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  if (!active) return null;

  function close(refocus = true) {
    setOpen(false);
    if (refocus) buttonRef.current?.focus();
  }

  function pick(id: string, name: string) {
    close();
    if (id === active?.id) return;
    setActiveOutlet(id);
    toast.success(`Outlet aktif: ${name}`);
  }

  function onPanelKey(e: React.KeyboardEvent) {
    const entries = [
      ...(panelRef.current?.querySelectorAll<HTMLElement>(
        "[role=menuitemradio],[role=menuitem]",
      ) ?? []),
    ];
    const index = entries.indexOf(document.activeElement as HTMLElement);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      entries[
        (index + (e.key === "ArrowDown" ? 1 : -1) + entries.length) %
          entries.length
      ]?.focus();
    } else if (e.key === "Escape") {
      e.preventDefault();
      close();
    } else if (e.key === "Tab") {
      close(false);
    }
  }

  return (
    <div ref={wrapRef} className="relative hidden min-w-0 md:block">
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={`Outlet aktif: ${active.name}. Ganti outlet`}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(e) => {
          if (!open && e.key === "ArrowDown") {
            e.preventDefault();
            setOpen(true);
          }
        }}
        className={cn(
          PILL,
          "w-full max-w-[15rem] gap-2.5 pl-1.5 pr-3 transition-colors hover:border-primary/40",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          open && "border-primary/50 ring-2 ring-primary/15",
        )}
      >
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
          <Store className="h-4 w-4" />
        </span>
        <span className="min-w-0 text-left leading-none">
          <span className="block text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
            Outlet
          </span>
          <span className="mt-0.5 block truncate text-sm font-semibold">
            {active.name}
          </span>
        </span>
        <ChevronDown
          className={cn(
            "h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200",
            open && "rotate-180",
          )}
        />
      </button>

      {open && (
        <div
          ref={panelRef}
          id={panelId}
          role="menu"
          aria-label="Pilih outlet"
          onKeyDown={onPanelKey}
          className="dropdown-pop absolute right-0 top-full z-50 mt-2 w-72 rounded-xl border border-border bg-card p-1 shadow-lg"
        >
          <p className="px-2.5 pb-1.5 pt-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            {list.length > 1 ? "Pilih outlet" : "Outlet aktif"}
          </p>
          <div className="scrollbar-slim max-h-72 overflow-y-auto">
            {list.map((o) => {
              const isActive = o.id === active.id;
              return (
                <button
                  key={o.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={isActive}
                  onClick={() => pick(o.id, o.name)}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left outline-none transition-colors",
                    isActive
                      ? "bg-primary/5"
                      : "hover:bg-muted focus-visible:bg-muted",
                    "focus-visible:ring-2 focus-visible:ring-ring",
                  )}
                >
                  <span
                    className={cn(
                      "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg",
                      isActive
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted text-muted-foreground",
                    )}
                  >
                    <Store className="h-4 w-4" />
                  </span>
                  <span className="min-w-0 flex-1 leading-tight">
                    <span
                      className={cn(
                        "block truncate text-sm font-medium",
                        isActive && "text-primary",
                      )}
                    >
                      {o.name}
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                      {o.address || o.phone || "Alamat belum diisi"}
                    </span>
                  </span>
                  {isActive && (
                    <Check className="h-4 w-4 shrink-0 text-primary" />
                  )}
                </button>
              );
            })}
          </div>
          {list.length <= 1 && (
            <p className="px-2.5 pb-1 pt-1.5 text-xs text-muted-foreground">
              Hanya ada satu outlet aktif.
            </p>
          )}
          {canManage && (
            <div className="mt-1 border-t border-border pt-1">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  close(false);
                  router.push("/settings");
                }}
                className="flex min-h-9 w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:bg-muted"
              >
                <Settings className="h-4 w-4" />
                Kelola outlet
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function UserMenu() {
  const [open, setOpen] = useState(false);
  // Keluar selalu lewat dialog konfirmasi (shift terbuka / keranjang berisi diingatkan).
  const [dialog, setDialog] = useState<"logout" | "close-shift" | "password" | "printer" | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const user = getUser();

  useEffect(() => {
    if (!open) return;
    function handleClick(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node))
        setOpen(false);
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", handleClick);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleClick);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  if (!user) return null;

  return (
    <div className="relative" ref={menuRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Menu akun"
        aria-haspopup="menu"
        aria-expanded={open}
        className={cn(
          "flex items-center gap-2 rounded-full py-1 pl-1 pr-2 transition-colors hover:bg-accent lg:h-10 lg:border lg:border-border lg:bg-card lg:shadow-sm lg:hover:border-primary/40",
          open && "lg:border-primary/50 lg:ring-2 lg:ring-primary/15",
        )}
      >
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
          {initials(user.name)}
        </span>
        <span className="hidden text-left leading-tight md:block lg:hidden 2xl:block">
          <span className="block max-w-[8rem] truncate text-sm font-medium">
            {user.name}
          </span>
          <span className="block text-xs text-muted-foreground">
            {ROLE_LABELS[user.role] ?? user.role}
          </span>
        </span>
        {/* Ponsel sangat sempit (320px): panah disembunyikan supaya avatar tidak keluar layar. */}
        <ChevronDown
          className={cn(
            "h-4 w-4 text-muted-foreground transition-transform max-[359px]:hidden",
            open && "rotate-180",
          )}
        />
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Akun"
          className="dropdown-pop absolute right-0 top-full z-50 mt-2 w-64 rounded-xl border border-border bg-card p-1 shadow-lg"
        >
          <div className="mb-1 flex items-center gap-2.5 border-b border-border px-2.5 pb-2.5 pt-2">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-primary">
              {initials(user.name)}
            </span>
            <div className="min-w-0 leading-tight">
              <p className="truncate text-sm font-semibold">{user.name}</p>
              <p className="mt-0.5 truncate text-xs text-muted-foreground">
                {ROLE_LABELS[user.role] ?? user.role}
                {user.email ? ` · ${user.email}` : ""}
              </p>
            </div>
          </div>
          <UiScalePicker />
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              setDialog("password");
            }}
            className="flex min-h-9 w-full items-center gap-2 rounded-lg px-2.5 py-2 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:bg-muted focus-visible:outline-none"
          >
            <KeyRound className="h-4 w-4" />
            Ganti password
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              setDialog("printer");
            }}
            className="flex min-h-9 w-full items-center gap-2 rounded-lg px-2.5 py-2 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:bg-muted focus-visible:outline-none"
          >
            <Printer className="h-4 w-4" />
            Printer struk
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              setDialog("logout");
            }}
            className="flex min-h-9 w-full items-center gap-2 rounded-lg px-2.5 py-2 text-sm text-destructive transition-colors hover:bg-destructive/10 focus-visible:bg-destructive/10 focus-visible:outline-none"
          >
            <LogOut className="h-4 w-4" />
            Keluar / ganti kasir
          </button>
        </div>
      )}

      <ChangePasswordDialog open={dialog === "password"} onClose={() => setDialog(null)} />
      <PrinterDialog open={dialog === "printer"} onClose={() => setDialog(null)} />
      <LogoutDialog
        open={dialog === "logout"}
        onClose={() => setDialog(null)}
        onCloseShift={() => setDialog("close-shift")}
      />
      <CloseShiftDialog
        open={dialog === "close-shift"}
        onClose={() => setDialog(null)}
      />
    </div>
  );
}

// Ukuran tampilan perangkat ini (lib/ui-scale.ts) — langsung berlaku tanpa
// menutup menu, supaya kasir bisa mencoba sampai pas di layar tabletnya.
function UiScalePicker() {
  const [scale, setScale] = useState<UiScale>("normal");
  useEffect(() => setScale(getUiScale()), []);
  return (
    <div className="mb-1 border-b border-border px-2.5 pb-2.5 pt-1.5">
      <p className="mb-1.5 text-xs font-medium text-muted-foreground">Ukuran tampilan</p>
      <div role="group" aria-label="Ukuran tampilan" className="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1">
        {UI_SCALES.map((option, i) => (
          <button
            key={option.value}
            type="button"
            role="menuitemradio"
            aria-checked={scale === option.value}
            onClick={() => {
              setUiScale(option.value);
              setScale(option.value);
            }}
            className={cn(
              "flex h-9 items-center justify-center gap-1 rounded-md font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              scale === option.value ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
          >
            <span aria-hidden className={["text-[11px]", "text-[13px]", "text-[15px]"][i]}>
              A
            </span>
            <span className="text-xs">{option.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
