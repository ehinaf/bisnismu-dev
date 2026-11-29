import { formatCurrency } from "@/lib/format";
import type { ModifierGroupDetail } from "@/lib/types";

type Rules = Pick<ModifierGroupDetail, "selection_type" | "is_required" | "min_select" | "max_select">;

/** Aturan dalam bahasa sehari-hari, sama dengan teks di pemilih opsi kasir. */
export function ruleText(group: Rules): string {
  if (group.selection_type === "single" || group.max_select === 1) return "Pilih 1";
  if (!group.is_required) return `Maks. ${group.max_select}`;
  const min = Math.max(group.min_select, 1);
  return min === group.max_select ? `Pilih ${min}` : `Pilih ${min}–${group.max_select}`;
}

/** "+Rp 2.000" / "−Rp 1.000" / "" (gratis). */
export function adjustmentText(value: number | string): string {
  const amount = Number(value);
  if (!amount) return "";
  return `${amount > 0 ? "+" : "−"}${formatCurrency(Math.abs(amount))}`;
}

/** Minimal pilihan yang harus diambil kasir (0 = opsional). */
export function minRequired(group: Rules): number {
  if (!group.is_required) return 0;
  return group.selection_type === "single" ? 1 : Math.max(group.min_select, 1);
}

/** Pilihan aktif kurang dari minimal → produk pemakai grup ini tidak bisa dijual. */
export function isBroken(group: ModifierGroupDetail): boolean {
  return group.modifiers.filter((m) => m.is_active).length < minRequired(group);
}

export interface GroupTemplate {
  name: string;
  hint: string;
  multiple: boolean;
  required: boolean;
  max: number;
  options: Array<{ name: string; price: number }>;
}

/** Contoh siap pakai supaya pengguna langsung paham bentuk grup. */
export const GROUP_TEMPLATES: GroupTemplate[] = [
  {
    name: "Level Pedas",
    hint: "Wajib · pilih 1",
    multiple: false,
    required: true,
    max: 1,
    options: [
      { name: "Tidak Pedas", price: 0 },
      { name: "Sedang", price: 0 },
      { name: "Pedas", price: 0 },
      { name: "Extra Pedas", price: 2000 },
    ],
  },
  {
    name: "Level Gula",
    hint: "Wajib · pilih 1",
    multiple: false,
    required: true,
    max: 1,
    options: [
      { name: "Normal", price: 0 },
      { name: "Less Sugar", price: 0 },
      { name: "Tanpa Gula", price: 0 },
    ],
  },
  {
    name: "Suhu",
    hint: "Wajib · pilih 1",
    multiple: false,
    required: true,
    max: 1,
    options: [
      { name: "Dingin", price: 0 },
      { name: "Panas", price: 0 },
    ],
  },
  {
    name: "Topping",
    hint: "Opsional · maks. 3",
    multiple: true,
    required: false,
    max: 3,
    options: [
      { name: "Keju", price: 3000 },
      { name: "Telur", price: 4000 },
      { name: "Sosis", price: 5000 },
    ],
  },
];
