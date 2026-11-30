"use client";

import { Suspense } from "react";
import { PurchaseOrderEditor } from "@/components/purchases/po-editor";

// useSearchParams (?restock=, ?supplier=) butuh batas Suspense saat dirender statis.
export default function NewPurchaseOrderPage() {
  return (
    <Suspense fallback={null}>
      <PurchaseOrderEditor />
    </Suspense>
  );
}
