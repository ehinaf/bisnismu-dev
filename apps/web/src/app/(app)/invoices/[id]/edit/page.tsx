"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { InvoiceForm } from "@/components/invoices/invoice-form";
import { ErrorBanner } from "@/components/ui/error-banner";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton, SkeletonRegion } from "@/components/ui/skeleton";
import { apiClient, ApiError } from "@/lib/api-client";
import type { AuthUser } from "@/lib/auth";
import { MANAGEMENT_ROLES, useRoleGuard } from "@/lib/hooks/use-management-guard";
import type { InvoiceDetail } from "@/lib/types";

const ROLES: ReadonlyArray<AuthUser["role"]> = [...MANAGEMENT_ROLES, "cashier"];

export default function EditInvoicePage() {
  const role = useRoleGuard(ROLES);
  const { id } = useParams<{ id: string }>();
  const [invoice, setInvoice] = useState<InvoiceDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiClient
      .get<InvoiceDetail>(`/invoices/${id}`)
      .then(setInvoice)
      .catch((err) => setError(err instanceof ApiError ? err.message : "Gagal memuat faktur."));
  }, [id]);

  if (!role) return null;
  return (
    <Page width="full">
      <PageHeader
        title={invoice ? `Ubah ${invoice.invoice_number}` : "Ubah faktur"}
        description="Nomor faktur tetap. Angka setiap bagian selalu mengikuti transaksinya."
        backHref={`/invoices/${id}`}
        backLabel="Faktur"
      />
      {error ? (
        <ErrorBanner message={error} />
      ) : !invoice ? (
        <SkeletonRegion label="Memuat faktur">
          <Skeleton className="h-96 rounded-2xl" />
        </SkeletonRegion>
      ) : invoice.status === "cancelled" ? (
        <ErrorBanner message="Faktur yang sudah dibatalkan tidak bisa diubah." />
      ) : (
        <InvoiceForm invoice={invoice} />
      )}
    </Page>
  );
}
