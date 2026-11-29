"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { PromoListSkeleton } from "@/components/promotions/promo-list";
import { DiscountsPanel } from "@/components/promotions/discounts-panel";
import { VouchersPanel } from "@/components/promotions/vouchers-panel";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { Tabs } from "@/components/ui/tabs";
import { apiClient } from "@/lib/api-client";
import { getUser } from "@/lib/auth";
import type { Business } from "@/lib/types";

const MANAGEMENT_ROLES = ["owner", "admin", "manager"];
const TABS = [
  { value: "discounts", label: "Promo otomatis" },
  { value: "vouchers", label: "Voucher" },
];

export default function PromotionsPage() {
  const router = useRouter();
  const [tab, setTab] = useState("discounts");
  // Tanggal promo dibaca dalam zona waktu usaha, sama seperti di server.
  const [timeZone, setTimeZone] = useState<string | null>(null);

  useEffect(() => {
    const user = getUser();
    if (!user || !MANAGEMENT_ROLES.includes(user.role)) {
      router.replace("/transactions");
      return;
    }
    apiClient
      .get<Business>("/tenant/business")
      .then((business) => setTimeZone(business.timezone))
      .catch(() => setTimeZone("Asia/Jakarta"));
  }, [router]);

  return (
    <Page width="full">
      <PageHeader title="Promo / Diskon" description="Promo otomatis dan kode voucher — berlaku untuk semua outlet" />
      <Tabs items={TABS} value={tab} onChange={setTab} />
      {!timeZone ? (
        <PromoListSkeleton label="Memuat promo" />
      ) : tab === "discounts" ? (
        <DiscountsPanel timeZone={timeZone} />
      ) : (
        <VouchersPanel timeZone={timeZone} />
      )}
    </Page>
  );
}
