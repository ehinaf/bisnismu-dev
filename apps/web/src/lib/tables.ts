import type { BadgeProps } from "@/components/ui/badge";
import type { DiningTable, OpenBillTransaction, TableStatus } from "@/lib/types";

export const TABLE_STATUS_LABEL: Record<TableStatus, string> = {
  available: "Tersedia",
  occupied: "Terisi",
  reserved: "Dipesan",
  inactive: "Nonaktif",
};

export const TABLE_STATUS_VARIANT: Record<TableStatus, NonNullable<BadgeProps["variant"]>> = {
  available: "success",
  occupied: "warning",
  reserved: "info",
  inactive: "muted",
};

/** Area tanpa nama dikumpulkan di grup ini (paling akhir). */
export const NO_AREA = "Tanpa area";

const collator = new Intl.Collator("id", { numeric: true, sensitivity: "base" });

/** Urut alami: "Meja 2" sebelum "Meja 10". */
export function compareTables(a: DiningTable, b: DiningTable): number {
  return collator.compare(a.name, b.name);
}

/** Meja dikelompokkan per area (urutan area = urutan kemunculan pertama setelah diurutkan), "Tanpa area" di akhir. */
export function groupTablesByArea(tables: DiningTable[]): { area: string; tables: DiningTable[] }[] {
  const groups = new Map<string, DiningTable[]>();
  for (const table of [...tables].sort(compareTables)) {
    const area = table.area?.trim() || NO_AREA;
    groups.set(area, [...(groups.get(area) ?? []), table]);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => (a === NO_AREA ? 1 : b === NO_AREA ? -1 : collator.compare(a, b)))
    .map(([area, list]) => ({ area, tables: list }));
}

/** Daftar nama area yang sudah dipakai (untuk saran di form meja). */
export function tableAreas(tables: DiningTable[]): string[] {
  return [...new Set(tables.map((t) => t.area?.trim()).filter((a): a is string => !!a))].sort(collator.compare);
}

/** "Indoor · 4 kursi" */
export function tableDetails(table: Pick<DiningTable, "area" | "capacity">): string {
  return [table.area, table.capacity ? `${table.capacity} kursi` : null].filter(Boolean).join(" · ");
}

/** Status yang ditampilkan: ada open bill di meja = Terisi, selain itu status baris meja. */
export function effectiveTableStatus(table: DiningTable, bill: OpenBillTransaction | undefined): TableStatus {
  return bill ? "occupied" : table.status;
}

/** Cocokkan pencarian di halaman meja: nama meja, area, pelanggan, no. order. */
export function tableMatches(table: DiningTable, bill: OpenBillTransaction | undefined, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [table.name, table.area, bill?.customer?.name, bill?.customer?.phone, bill?.transaction_number]
    .filter(Boolean)
    .some((text) => text!.toLowerCase().includes(q));
}
