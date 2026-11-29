"use client";

import { useEffect, useState } from "react";
import {
  CreditCard,
  Gift,
  Percent,
  Receipt,
  ShieldAlert,
  SlidersHorizontal,
  Store,
  Users,
  type LucideIcon,
} from "lucide-react";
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
import { getUser } from "@/lib/auth";
import { cn } from "@/lib/utils";
import type { UserRole } from "@/lib/types";

type SectionId = "usaha" | "fitur" | "pajak" | "outlet" | "pengguna" | "pembayaran" | "loyalti";

const SECTIONS: Array<{ id: SectionId; label: string; hint: string; icon: LucideIcon }> = [
  { id: "usaha", label: "Usaha & Struk", hint: "Nama, teks struk, pembulatan", icon: Receipt },
  { id: "fitur", label: "Fitur", hint: "Meja, kasbon, booking, komisi", icon: SlidersHorizontal },
  { id: "pajak", label: "Pajak & Biaya", hint: "PPN dan service charge", icon: Percent },
  { id: "outlet", label: "Outlet", hint: "Tempat berjualan", icon: Store },
  { id: "pengguna", label: "Pengguna & Izin", hint: "Akun, peran, PIN", icon: Users },
  { id: "pembayaran", label: "Metode Pembayaran", hint: "Tunai, QRIS, transfer", icon: CreditCard },
  { id: "loyalti", label: "Program Loyalti", hint: "Perolehan & nilai poin", icon: Gift },
];

const isSection = (value: string): value is SectionId => SECTIONS.some((s) => s.id === value);

export default function SettingsPage() {
  const [me, setMe] = useState<{ id: string; role: UserRole } | null | undefined>(undefined);
  const [section, setSection] = useState<SectionId>("usaha");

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
        <div className="grid items-start gap-4 lg:grid-cols-[17rem_minmax(0,60rem)] lg:gap-6">
          <nav aria-label="Bagian pengaturan" className="min-w-0 lg:sticky lg:top-20">
            <ul className="scrollbar-slim flex gap-1.5 overflow-x-auto pb-0.5 lg:flex-col lg:gap-1 lg:rounded-2xl lg:border lg:border-border lg:bg-card lg:p-2">
              {SECTIONS.map(({ id, label, hint, icon: Icon }) => {
                const active = id === section;
                return (
                  <li key={id} className="shrink-0">
                    <button
                      type="button"
                      aria-current={active ? "page" : undefined}
                      onClick={() => choose(id)}
                      className={cn(
                        "flex w-full items-center gap-3 whitespace-nowrap rounded-full border px-3.5 py-2 text-left text-sm font-medium transition-colors",
                        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:whitespace-normal lg:rounded-xl lg:border-transparent",
                        active
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-card text-muted-foreground hover:text-foreground lg:bg-transparent lg:hover:bg-muted",
                      )}
                    >
                      <Icon aria-hidden className="h-4 w-4 shrink-0" />
                      <span className="min-w-0">
                        <span className="block">{label}</span>
                        <span
                          className={cn(
                            "hidden text-xs font-normal lg:block",
                            active ? "text-primary-foreground/80" : "text-muted-foreground",
                          )}
                        >
                          {hint}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>

          {/* Semua kartu tetap terpasang (hanya disembunyikan) supaya isian yang
              belum disimpan tidak hilang saat berpindah bagian. */}
          <div className="min-w-0">
            <div hidden={section !== "usaha"}>
              <BusinessCard />
            </div>
            <div hidden={section !== "fitur"}>
              <FeaturesCard />
            </div>
            <div hidden={section !== "pajak"}>
              <TaxesCard />
            </div>
            <div hidden={section !== "outlet"}>
              <OutletsCard />
            </div>
            <div hidden={section !== "pengguna"}>
              <UsersCard currentUserId={me.id} currentRole={me.role} />
            </div>
            <div hidden={section !== "pembayaran"}>
              <PaymentChannelsCard />
            </div>
            <div hidden={section !== "loyalti"}>
              <LoyaltyProgramCard />
            </div>
          </div>
        </div>
      ) : null}
    </Page>
  );
}
