"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ClipboardList, Plus } from "lucide-react";
import { PreorderBoard } from "@/components/preorders/preorder-board";
import { PreorderNeedsPanel } from "@/components/preorders/preorder-needs";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton, SkeletonRegion } from "@/components/ui/skeleton";
import { Tabs } from "@/components/ui/tabs";
import type { AuthUser } from "@/lib/auth";
import { MANAGEMENT_ROLES, useRoleGuard } from "@/lib/hooks/use-management-guard";
import { useActiveOutlet } from "@/lib/stores/outlet-store";
import { useBusinessSettings } from "@/lib/stores/settings-store";
import { cn } from "@/lib/utils";

// Kasir mencatat pesanan & DP; staf dapur melihat daftar dan kebutuhan bahan.
const ROLES: ReadonlyArray<AuthUser["role"]> = [...MANAGEMENT_ROLES, "cashier", "staff"];

export default function PreordersPage() {
  const role = useRoleGuard(ROLES);
  const outlet = useActiveOutlet();
  const settings = useBusinessSettings();
  const [tab, setTab] = useState("orders");
  // Tautan dari Dashboard / Bantuan: ?tab=needs
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("tab") === "needs") setTab("needs");
  }, []);

  if (!role) return null;
  const canCreate = role !== "staff";
  const canManage = MANAGEMENT_ROLES.includes(role);

  if (settings && !settings.enable_preorders) {
    return (
      <Page width="full">
        <PageHeader title="Pesanan" />
        <EmptyState
          icon={ClipboardList}
          title="Fitur belum aktif"
          description={
            canManage
              ? "Aktifkan Pesanan (pre-order) di Pengaturan → Fitur untuk mencatat pesanan catering atau kue dengan DP."
              : "Minta pemilik atau manajer mengaktifkan Pesanan di Pengaturan."
          }
        />
      </Page>
    );
  }

  return (
    <Page width="full">
      <PageHeader
        title="Pesanan"
        description={`${outlet ? `${outlet.name} — ` : ""}pesanan jauh hari, DP, dan kebutuhan bahan`}
        action={
          canCreate && outlet ? (
            <Link href="/preorders/new" className={cn(buttonVariants(), "rounded-lg")}>
              <Plus className="h-4 w-4" /> Pesanan Baru
            </Link>
          ) : undefined
        }
      />
      <div className="print:hidden">
        <Tabs
          items={[
            { value: "orders", label: "Daftar pesanan" },
            { value: "needs", label: "Kebutuhan bahan" },
          ]}
          value={tab}
          onChange={setTab}
        />
      </div>
      {!settings || !outlet ? (
        <SkeletonRegion label="Memuat halaman">
          <Skeleton className="h-64 rounded-2xl" />
        </SkeletonRegion>
      ) : tab === "needs" ? (
        <PreorderNeedsPanel key={outlet.id} outlet={outlet} canPurchase={canManage} />
      ) : (
        <PreorderBoard key={outlet.id} outlet={outlet} />
      )}
    </Page>
  );
}
