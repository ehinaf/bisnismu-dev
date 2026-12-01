"use client";

import { useState, useEffect } from "react";
import { CalendarClock, Plus } from "lucide-react";
import { BookingBoard } from "@/components/bookings/booking-board";
import { CommissionTab } from "@/components/commissions/commission-tab";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton, SkeletonRegion } from "@/components/ui/skeleton";
import { Tabs } from "@/components/ui/tabs";
import type { AuthUser } from "@/lib/auth";
import { MANAGEMENT_ROLES, useRoleGuard } from "@/lib/hooks/use-management-guard";
import { useActiveOutlet } from "@/lib/stores/outlet-store";
import { useBusinessSettings } from "@/lib/stores/settings-store";

// Kasir ikut mengurus jadwal (melihat, membuat, menghubungi, membayar).
const ROLES: ReadonlyArray<AuthUser["role"]> = [...MANAGEMENT_ROLES, "cashier"];

export default function BookingsPage() {
  const role = useRoleGuard(ROLES);
  const outlet = useActiveOutlet();
  const settings = useBusinessSettings();
  const [selectedTab, setTab] = useState("bookings");
  // Tautan dari Dashboard: ?tab=commission
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("tab") === "commission") setTab("commission");
  }, []);
  const [creating, setCreating] = useState(false);

  if (!role) return null;

  const canManage = MANAGEMENT_ROLES.includes(role);
  const bookingsEnabled = !!settings?.enable_bookings;
  const commissionEnabled = !!settings?.enable_commission && canManage;
  // Tab fitur yang mati tidak ditampilkan; bila booking mati, mulai dari komisi.
  const tab = bookingsEnabled && (selectedTab === "bookings" || !commissionEnabled) ? "bookings" : "commission";
  const title = canManage ? "Booking & Komisi" : "Booking";

  if (settings && !bookingsEnabled && !commissionEnabled) {
    return (
      <Page width="full">
        <PageHeader title={title} />
        <EmptyState
          icon={CalendarClock}
          title="Fitur belum aktif"
          description={
            canManage
              ? "Aktifkan Booking layanan atau Komisi staf di Pengaturan → Fitur."
              : "Minta pemilik atau manajer mengaktifkan Booking layanan di Pengaturan."
          }
        />
      </Page>
    );
  }

  const description = !canManage ? "jadwal layanan" : "jadwal layanan dan komisi staf";

  return (
    <Page width="full">
      <PageHeader
        title={title}
        description={`${outlet ? `${outlet.name} — ` : ""}${description}`}
        action={
          settings && tab === "bookings" ? (
            <Button disabled={!outlet} onClick={() => setCreating(true)}>
              <Plus className="h-4 w-4" /> Booking Baru
            </Button>
          ) : undefined
        }
      />
      {bookingsEnabled && commissionEnabled && (
        <Tabs
          items={[
            { value: "bookings", label: "Booking" },
            { value: "commission", label: "Komisi" },
          ]}
          value={tab}
          onChange={setTab}
        />
      )}

      {!settings || (tab === "bookings" && !outlet) ? (
        <SkeletonRegion label="Memuat halaman">
          <Skeleton className="h-64 rounded-2xl" />
        </SkeletonRegion>
      ) : tab === "commission" ? (
        <CommissionTab outlet={outlet} />
      ) : (
        outlet && (
          <BookingBoard
            // Ganti outlet = mulai bersih, tanpa sisa form atau daftar outlet lain.
            key={outlet.id}
            outlet={outlet}
            canManage={canManage}
            creating={creating}
            onCreate={() => setCreating(true)}
            onCloseCreate={() => setCreating(false)}
          />
        )
      )}
    </Page>
  );
}
