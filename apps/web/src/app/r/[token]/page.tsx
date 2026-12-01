"use client";

import { use, useCallback, useEffect, useState } from "react";
import { ReceiptText, WifiOff } from "lucide-react";
import { PublicReceiptView } from "@/components/receipt/public-receipt-view";
import { ReceiptPaperSkeleton } from "@/components/receipt/receipt-paper";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { apiClient, ApiError } from "@/lib/api-client";
import type { PublicReceipt } from "@/lib/types";

const SHELL = "flex min-h-screen justify-center px-4 py-6 sm:py-10 print:min-h-0 print:p-0";

// Struk publik dari tautan WhatsApp — di luar grup (app): tanpa login & sidebar.
export default function PublicReceiptPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const [receipt, setReceipt] = useState<PublicReceipt | null>(null);
  // "missing" = tautan salah; "failed" = gangguan sementara, bisa dicoba lagi.
  const [error, setError] = useState<"missing" | "failed" | null>(null);

  const load = useCallback(() => {
    setError(null);
    apiClient
      .getPublic<PublicReceipt>(`/public/receipts/${token}`)
      .then(setReceipt)
      .catch((err) => setError(err instanceof ApiError && err.status === 404 ? "missing" : "failed"));
  }, [token]);

  useEffect(() => load(), [load]);

  if (error) {
    return (
      <main className={`${SHELL} items-center`}>
        <div className="w-full max-w-sm">
          {error === "missing" ? (
            <EmptyState
              icon={ReceiptText}
              title="Struk tidak ditemukan"
              description="Periksa tautan yang Anda terima, atau minta toko mengirimnya lagi."
            />
          ) : (
            <EmptyState
              icon={WifiOff}
              title="Struk belum bisa dimuat"
              description="Periksa koneksi internet, lalu coba lagi."
              action={
                <Button size="sm" onClick={load}>
                  Coba lagi
                </Button>
              }
            />
          )}
        </div>
      </main>
    );
  }

  return (
    <main className={SHELL}>
      {receipt ? (
        <PublicReceiptView receipt={receipt} />
      ) : (
        <div className="flex w-full max-w-sm flex-col gap-4">
          <Skeleton className="h-44 rounded-2xl" />
          <ReceiptPaperSkeleton className="h-fit rounded-2xl" />
        </div>
      )}
    </main>
  );
}
