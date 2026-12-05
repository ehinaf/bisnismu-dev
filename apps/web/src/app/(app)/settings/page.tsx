"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CreditCard,
  Gift,
  Palette,
  Percent,
  Receipt,
  ScrollText,
  ShieldAlert,
  SlidersHorizontal,
  Store,
  Users,
  type LucideIcon,
} from "lucide-react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { Page } from "@/components/ui/page";
import { BusinessCard } from "@/components/settings/business-card";
import { FeaturesCard } from "@/components/settings/features-card";
import { OutletsCard } from "@/components/settings/outlets-card";
import { PaymentChannelsCard } from "@/components/settings/payment-channels-card";
import { TaxesCard } from "@/components/settings/taxes-card";
import { UsersCard } from "@/components/settings/users-card";
import { LoyaltyProgramCard } from "@/components/settings/loyalty-program-card";
import { AuditLogCard } from "@/components/settings/audit-log-card";
import { ThemeCard } from "@/components/settings/theme-card";
import { UnsavedContext, type SectionId } from "@/components/settings/unsaved";
import { getUser } from "@/lib/auth";
import { cn } from "@/lib/utils";
import type { UserRole } from "@/lib/types";

const SECTIONS: Array<{ id: SectionId; label: string; hint: string; icon: LucideIcon; ownerOnly?: boolean }> = [
  { id: "usaha", label: "Usaha & Struk", hint: "Profil, zona waktu, teks struk", icon: Receipt },
  { id: "fitur", label: "Fitur", hint: "Meja, kasbon, booking, komisi", icon: SlidersHorizontal },
  { id: "pajak", label: "Pajak & Biaya", hint: "PPN dan service charge", icon: Percent },
  { id: "outlet", label: "Outlet", hint: "Tempat berjualan", icon: Store },
  { id: "pengguna", label: "Pengguna & Izin", hint: "Akun, peran, PIN", icon: Users },
  { id: "pembayaran", label: "Metode Pembayaran", hint: "Tunai, QRIS, transfer", icon: CreditCard },
  { id: "loyalti", label: "Program Loyalti", hint: "Perolehan & nilai poin", icon: Gift },
  { id: "tampilan", label: "Warna Tema", hint: "Warna aplikasi usaha Anda", icon: Palette, ownerOnly: true },
  { id: "aktivitas", label: "Log Aktivitas", hint: "Siapa mengubah apa & kapan", icon: ScrollText },
];

const isSection = (value: string): value is SectionId => SECTIONS.some((s) => s.id === value);

export default function SettingsPage() {
  const router = useRouter();
  const [me, setMe] = useState<{ id: string; role: UserRole } | null | undefined>(undefined);
  const [section, setSection] = useState<SectionId>("usaha");
  const [dirty, setDirty] = useState<Partial<Record<SectionId, boolean>>>({});
  const [leaveTo, setLeaveTo] = useState<string | null>(null);

  const reportDirty = useCallback(
    (id: SectionId, value: boolean) => setDirty((all) => (!!all[id] === value ? all : { ...all, [id]: value })),
    [],
  );
  const unsaved = SECTIONS.filter((s) => dirty[s.id]);
  const sections = SECTIONS.filter((s) => !s.ownerOnly || me?.role === "owner");
  // Tautan #tampilan yang dibuka admin jatuh ke bagian pertama, bukan halaman kosong.
  const shown: SectionId = sections.some((s) => s.id === section) ? section : "usaha";

  useEffect(() => {
    const user = getUser();
    setMe(user && (user.role === "owner" || user.role === "admin") ? { id: user.id, role: user.role } : null);
  }, []);

  // Bagian aktif tersimpan di alamat (#pajak) supaya bisa ditautkan & bertahan saat muat ulang.
  useEffect(() => {
    function fromHash() {
      const id = window.location.hash.slice(1);
      if (isSection(id)) setSection(id);
    }
    fromHash();
    window.addEventListener("hashchange", fromHash);
    return () => window.removeEventListener("hashchange", fromHash);
  }, []);

  // Isian belum disimpan: muat ulang/tutup tab memakai dialog bawaan browser,
  // klik tautan di aplikasi memakai dialog konfirmasi sendiri.
  useEffect(() => {
    if (unsaved.length === 0) return;
    function beforeUnload(e: BeforeUnloadEvent) {
      e.preventDefault();
    }
    function onClick(e: MouseEvent) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = (e.target as HTMLElement | null)?.closest("a[href]");
      if (!(link instanceof HTMLAnchorElement) || link.target === "_blank") return;
      const url = new URL(link.href);
      if (url.origin !== window.location.origin) return;
      if (url.pathname === window.location.pathname) return;
      e.preventDefault();
      e.stopPropagation();
      setLeaveTo(url.pathname + url.search + url.hash);
    }
    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [unsaved.length]);

  function choose(id: SectionId) {
    setSection(id);
    window.history.replaceState(null, "", `#${id}`);
  }

  return (
    <Page width="full">
      <PageHeader title="Pengaturan" description="Atur usaha, kasir, dan siapa yang boleh mengaksesnya" />

      {me === null ? (
        <EmptyState
          icon={ShieldAlert}
          title="Tidak punya akses"
          description="Hanya pemilik atau admin yang dapat membuka pengaturan."
        />
      ) : me ? (
        <UnsavedContext.Provider value={reportDirty}>
          <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[17rem_minmax(0,1fr)] xl:gap-6">
            <nav aria-label="Bagian pengaturan" className="min-w-0 xl:sticky xl:top-4">
              <ul className="scrollbar-slim flex gap-1.5 overflow-x-auto pb-0.5 xl:flex-col xl:gap-1 xl:rounded-2xl xl:border xl:border-border xl:bg-card xl:p-2">
                {sections.map(({ id, label, hint, icon: Icon }) => {
                  const active = id === shown;
                  return (
                    <li key={id} className="shrink-0">
                      <button
                        type="button"
                        aria-current={active ? "page" : undefined}
                        onClick={() => choose(id)}
                        className={cn(
                          "flex w-full items-center gap-3 whitespace-nowrap rounded-full border px-3.5 py-2 text-left text-sm font-medium transition-colors",
                          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring xl:whitespace-normal xl:rounded-xl xl:border-transparent",
                          active
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-border bg-card text-muted-foreground hover:text-foreground xl:bg-transparent xl:hover:bg-muted",
                        )}
                      >
                        <Icon aria-hidden className="h-4 w-4 shrink-0" />
                        <span className="min-w-0 flex-1">
                          <span className="block">{label}</span>
                          <span
                            className={cn(
                              "hidden text-xs font-normal xl:block",
                              active ? "text-primary-foreground/80" : "text-muted-foreground",
                            )}
                          >
                            {hint}
                          </span>
                        </span>
                        {dirty[id] && (
                          <span
                            className={cn(
                              "h-2 w-2 shrink-0 rounded-full",
                              active ? "bg-primary-foreground" : "bg-warning",
                            )}
                          >
                            <span className="sr-only">(belum disimpan)</span>
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </nav>

            {/* Semua kartu tetap terpasang (hanya disembunyikan) supaya isian yang
                belum disimpan tidak hilang saat berpindah bagian. Lebar dibatasi
                supaya formulir tetap mudah dibaca di layar lebar. */}
            <div className="min-w-0 max-w-[72rem]">
              <div hidden={shown !== "usaha"}>
                <BusinessCard />
              </div>
              <div hidden={shown !== "fitur"}>
                <FeaturesCard onOpenSection={choose} />
              </div>
              <div hidden={shown !== "pajak"}>
                <TaxesCard />
              </div>
              <div hidden={shown !== "outlet"}>
                <OutletsCard />
              </div>
              <div hidden={shown !== "pengguna"}>
                <UsersCard currentUserId={me.id} currentRole={me.role} />
              </div>
              <div hidden={shown !== "pembayaran"}>
                <PaymentChannelsCard />
              </div>
              <div hidden={shown !== "loyalti"}>
                <LoyaltyProgramCard onOpenSection={choose} />
              </div>
              {me.role === "owner" && (
                <div hidden={shown !== "tampilan"}>
                  <ThemeCard />
                </div>
              )}
              {/* Hanya dibaca (tidak ada isian), jadi baru dimuat saat dibuka. */}
              {shown === "aktivitas" && <AuditLogCard />}
            </div>
          </div>

          <ConfirmDialog
            open={leaveTo !== null}
            title="Tinggalkan Pengaturan?"
            description={`Perubahan di ${unsaved.map((s) => s.label).join(" dan ")} belum disimpan dan akan hilang.`}
            confirmLabel="Tinggalkan"
            destructive
            onConfirm={() => {
              const to = leaveTo;
              setLeaveTo(null);
              setDirty({});
              if (to) router.push(to);
            }}
            onClose={() => setLeaveTo(null)}
          />
        </UnsavedContext.Provider>
      ) : null}
    </Page>
  );
}
