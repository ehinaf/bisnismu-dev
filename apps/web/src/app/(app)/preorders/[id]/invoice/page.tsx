"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Printer } from "lucide-react";
import { PreorderDocument, type PreorderDocumentKind } from "@/components/preorders/preorder-document";
import { Button } from "@/components/ui/button";
import { ErrorBanner } from "@/components/ui/error-banner";
import { FilterChips } from "@/components/ui/filter-chips";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton, SkeletonRegion } from "@/components/ui/skeleton";
import { apiClient, ApiError } from "@/lib/api-client";
import type { AuthUser } from "@/lib/auth";
import { MANAGEMENT_ROLES, useRoleGuard } from "@/lib/hooks/use-management-guard";
import { useBusinessSettings } from "@/lib/stores/settings-store";
import type { Business, PreorderDetail } from "@/lib/types";

const ROLES: ReadonlyArray<AuthUser["role"]> = [...MANAGEMENT_ROLES, "cashier"];
const KINDS: ReadonlyArray<{ value: PreorderDocumentKind; label: string }> = [
  { value: "invoice", label: "Invoice" },
  { value: "quotation", label: "Penawaran harga" },
];

export default function PreorderInvoicePage() {
  const role = useRoleGuard(ROLES);
  const { id } = useParams<{ id: string }>();
  const settings = useBusinessSettings();
  const [order, setOrder] = useState<PreorderDetail | null>(null);
  const [business, setBusiness] = useState<Business | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [kind, setKind] = useState<PreorderDocumentKind>("invoice");

  useEffect(() => {
    apiClient
      .get<PreorderDetail>(`/preorders/${id}`)
      .then(setOrder)
      .catch((err) => setError(err instanceof ApiError ? err.message : "Gagal memuat pesanan."));
    apiClient
      .get<Business>("/tenant/business")
      .then(setBusiness)
      .catch(() => setBusiness(null));
  }, [id]);

  if (!role) return null;
  return (
    <Page width="wide" className="print:max-w-none print:p-0">
      <div className="no-print flex flex-col gap-4">
        <PageHeader
          title={order ? `Dokumen ${order.transaction_number}` : "Dokumen pesanan"}
          description="Cetak atau simpan sebagai PDF, lalu kirim ke pelanggan."
          backHref={`/preorders/${id}`}
          backLabel="Detail pesanan"
          action={
            <Button onClick={() => window.print()} disabled={!order}>
              <Printer className="h-4 w-4" /> Cetak / simpan PDF
            </Button>
          }
        />
        <FilterChips label="Jenis dokumen" options={KINDS} value={kind} onChange={setKind} />
      </div>
      {error ? (
        <ErrorBanner message={error} />
      ) : !order ? (
        <SkeletonRegion label="Memuat dokumen">
          <Skeleton className="mt-4 h-[40rem] rounded-xl" />
        </SkeletonRegion>
      ) : (
        <div className="mt-4 overflow-x-auto rounded-xl border border-border bg-white p-8 shadow-sm print:mt-0 print:overflow-visible print:rounded-none print:border-0 print:p-0 print:shadow-none">
          <PreorderDocument
            order={order}
            business={business}
            kind={kind}
            footer={settings?.receipt_footer}
            className="mx-auto min-w-[40rem] max-w-[52rem]"
          />
        </div>
      )}
    </Page>
  );
}
