"use client";

import { Suspense } from "react";
import { useParams } from "next/navigation";
import { PurchaseOrderEditor } from "@/components/purchases/po-editor";

export default function EditPurchaseOrderPage() {
  const { id } = useParams<{ id: string }>();
  return (
    <Suspense fallback={null}>
      <PurchaseOrderEditor orderId={id} />
    </Suspense>
  );
}
