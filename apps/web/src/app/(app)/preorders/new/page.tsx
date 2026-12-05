"use client";

import { PreorderForm } from "@/components/preorders/preorder-form";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton, SkeletonRegion } from "@/components/ui/skeleton";
import type { AuthUser } from "@/lib/auth";
import { MANAGEMENT_ROLES, useRoleGuard } from "@/lib/hooks/use-management-guard";
import { useActiveOutlet } from "@/lib/stores/outlet-store";

const ROLES: ReadonlyArray<AuthUser["role"]> = [...MANAGEMENT_ROLES, "cashier"];

export default function NewPreorderPage() {
  const role = useRoleGuard(ROLES);
  const outlet = useActiveOutlet();
  if (!role) return null;
  return (
    <Page width="full">
      <PageHeader
        title="Pesanan Baru"
        description={outlet ? `${outlet.name} — harga dikunci saat disimpan, stok dipotong saat pesanan selesai` : undefined}
        backHref="/preorders"
        backLabel="Pesanan"
      />
      {outlet ? (
        <PreorderForm key={outlet.id} outlet={outlet} />
      ) : (
        <SkeletonRegion label="Memuat formulir">
          <Skeleton className="h-96 rounded-2xl" />
        </SkeletonRegion>
      )}
    </Page>
  );
}
