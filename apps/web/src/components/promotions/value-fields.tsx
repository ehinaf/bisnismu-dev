import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MoneyInput } from "@/components/ui/money-input";
import { Select } from "@/components/ui/select";
import type { DiscountType } from "@/lib/types";

export interface DiscountValue {
  discount_type: DiscountType;
  /** Persen disimpan sebagai teks supaya "2,5" bisa diketik bertahap. */
  percent: string;
  amount: number;
}

export const emptyValue = (): DiscountValue => ({ discount_type: "percentage", percent: "", amount: 0 });

export function toValueForm(type: DiscountType, value: string): DiscountValue {
  return {
    discount_type: type,
    percent: type === "percentage" ? String(Number(value)) : "",
    amount: type === "fixed_amount" ? Number(value) : 0,
  };
}

/** Nilai untuk API, atau pesan kesalahan. */
export function readValue(form: DiscountValue): { value: number } | { error: string } {
  if (form.discount_type === "fixed_amount") {
    return form.amount > 0 ? { value: form.amount } : { error: "Isi nominal potongan." };
  }
  const text = form.percent.trim().replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(text) || Number(text) <= 0 || Number(text) > 100) {
    return { error: "Isi persen antara 0 dan 100 (maksimal 2 angka desimal)." };
  }
  return { value: Number(text) };
}

export function ValueFields({
  idPrefix,
  form,
  onChange,
}: {
  idPrefix: string;
  form: DiscountValue;
  onChange: (next: DiscountValue) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-3">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${idPrefix}-type`}>Jenis potongan</Label>
        <Select
          id={`${idPrefix}-type`}
          value={form.discount_type}
          onChange={(e) => onChange({ ...form, discount_type: e.target.value as DiscountType })}
        >
          <option value="percentage">Persen (%)</option>
          <option value="fixed_amount">Nominal (Rp)</option>
        </Select>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${idPrefix}-value`}>{form.discount_type === "percentage" ? "Persen" : "Nominal (Rp)"}</Label>
        {form.discount_type === "percentage" ? (
          <Input
            id={`${idPrefix}-value`}
            inputMode="decimal"
            autoComplete="off"
            placeholder="10"
            value={form.percent}
            onChange={(e) => onChange({ ...form, percent: e.target.value })}
          />
        ) : (
          <MoneyInput
            id={`${idPrefix}-value`}
            placeholder="0"
            value={form.amount}
            onValueChange={(amount) => onChange({ ...form, amount })}
          />
        )}
      </div>
    </div>
  );
}

export function PeriodFields({
  idPrefix,
  start,
  end,
  onChange,
}: {
  idPrefix: string;
  start: string;
  end: string;
  onChange: (start: string, end: string) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${idPrefix}-start`}>Berlaku mulai</Label>
          <Input
            id={`${idPrefix}-start`}
            type="date"
            value={start}
            max={end || undefined}
            onChange={(e) => onChange(e.target.value, end)}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${idPrefix}-end`}>Sampai</Label>
          <Input
            id={`${idPrefix}-end`}
            type="date"
            value={end}
            min={start || undefined}
            onChange={(e) => onChange(start, e.target.value)}
          />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">Kosongkan bila tidak dibatasi. Tanggal akhir berlaku sampai tengah malam.</p>
    </div>
  );
}
