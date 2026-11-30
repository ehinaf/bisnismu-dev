"use client";

import { useEffect, useState } from "react";
import { apiClient } from "@/lib/api-client";
import { addMoney } from "@/lib/money";
import type { PromotionSummary, PromotionUsage } from "@/lib/types";

/**
 * Total diskon yang sudah diberikan promo atau voucher. null = belum termuat
 * atau gagal — daftar promo tetap tampil tanpa angkanya.
 */
export function usePromotionSummary(kind: keyof PromotionSummary) {
  const [rows, setRows] = useState<PromotionUsage[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    apiClient
      .get<PromotionSummary>("/promotion/summary")
      .then((summary) => !cancelled && setRows(summary[kind]))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [kind]);

  if (!rows) return null;
  const byId = new Map(rows.map((r) => [r.id, r]));
  return {
    /** Termasuk promo yang sudah dihapus, jadi bisa lebih besar dari jumlah semua kartu. */
    total: addMoney(...rows.map((r) => r.total)),
    of: (id: string) => ({ total: byId.get(id)?.total ?? "0", count: byId.get(id)?.transaction_count ?? 0 }),
  };
}
