import type { DateRange } from "@/components/ui/date-range";
import type { DailySalesRow, PaymentMethodRow, ProfitLossSummary, TopItemRow } from "@/lib/types";

export const REPORT_TABS = [
  { value: "ringkasan", label: "Ringkasan" },
  { value: "penjualan", label: "Penjualan" },
  { value: "produk", label: "Produk" },
  { value: "laba-rugi", label: "Laba Rugi" },
  { value: "utang", label: "Utang Supplier" },
] as const;

export type ReportTab = (typeof REPORT_TABS)[number]["value"];

export interface Report {
  range: DateRange;
  profitLoss: ProfitLossSummary;
  /** null bila pembandingnya gagal dimuat — laporan utama tetap tampil. */
  previous: { range: DateRange; profitLoss: ProfitLossSummary } | null;
  daily: DailySalesRow[];
  topItems: TopItemRow[];
  methods: PaymentMethodRow[];
}
