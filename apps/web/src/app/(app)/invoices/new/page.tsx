"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { InvoiceForm } from "@/components/invoices/invoice-form";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import type { AuthUser } from "@/lib/auth";
import { MANAGEMENT_ROLES, useRoleGuard } from "@/lib/hooks/use-management-guard";

const ROLES: ReadonlyArray<AuthUser["role"]> = [...MANAGEMENT_ROLES, "cashier"];

// useSearchParams (?transactions=id1,id2) butuh batas Suspense saat dirender statis.
export default function NewInvoicePage() {
  return (
    <Suspense fallback={null}>
      <NewInvoiceContent />
    </Suspense>
  );
}

function NewInvoiceContent() {
  const role = useRoleGuard(ROLES);
  const params = useSearchParams();
  const ids = (params.get("transactions") ?? "").split(",").filter(Boolean);
  const customerId = params.get("customer");
  const from = ids.length === 1 ? `/receipt/${ids[0]}` : customerId ? `/customers/${customerId}` : "/invoices";
  if (!role) return null;
  return (
    <Page width="full">
      <PageHeader
        title="Faktur Baru"
        description="Pilih transaksi yang sudah selesai. Beberapa transaksi digabung jadi satu faktur dengan subtotal per bagian."
        backHref={from}
        backLabel={ids.length === 1 ? "Transaksi" : customerId ? "Pelanggan" : "Faktur"}
      />
      <InvoiceForm initialIds={ids} initialCustomerId={customerId} />
    </Page>
  );
}
