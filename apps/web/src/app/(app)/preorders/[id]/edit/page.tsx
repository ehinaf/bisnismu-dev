"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { PreorderForm } from "@/components/preorders/preorder-form";
import { ErrorBanner } from "@/components/ui/error-banner";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton, SkeletonRegion } from "@/components/ui/skeleton";
import { apiClient, ApiError } from "@/lib/api-client";
import type { AuthUser } from "@/lib/auth";
import { MANAGEMENT_ROLES, useRoleGuard } from "@/lib/hooks/use-management-guard";
import type { PreorderDetail } from "@/lib/types";

const ROLES: ReadonlyArray<AuthUser["role"]> = [...MANAGEMENT_ROLES, "cashier"];

export default function EditPreorderPage() {
  const role = useRoleGuard(ROLES);
  const { id } = useParams<{ id: string }>();
  const [order, setOrder] = useState<PreorderDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiClient
      .get<PreorderDetail>(`/preorders/${id}`)
      .then(setOrder)
      .catch((err) => setError(err instanceof ApiError ? err.message : "Gagal memuat pesanan."));
  }, [id]);

  if (!role) return null;
  return (
    <Page width="full">
      <PageHeader
        title={order ? `Ubah Pesanan ${order.transaction_number}` : "Ubah Pesanan"}
        description={order ? `${order.outlet.name} — ${order.customer?.name ?? "tanpa pelanggan"}` : undefined}
        backHref={`/preorders/${id}`}
        backLabel="Detail pesanan"
      />
      {error ? (
        <ErrorBanner message={error} />
      ) : !order ? (
        <SkeletonRegion label="Memuat pesanan">
          <Skeleton className="h-96 rounded-2xl" />
        </SkeletonRegion>
      ) : order.status !== "open" ? (
        <ErrorBanner message="Pesanan ini sudah selesai atau dibatalkan — tidak bisa diubah." />
      ) : (
        <PreorderForm outlet={order.outlet} order={order} />
      )}
    </Page>
  );
}
