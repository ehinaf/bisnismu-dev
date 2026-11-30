import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MoneyInput } from "@/components/ui/money-input";
import { formatCurrency } from "@/lib/format";
import { addDays, endOfMonth } from "@/lib/promotions";
import type { DiscountType } from "@/lib/types";
import { cn } from "@/lib/utils";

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
    percent: type === "percentage" ? String(Number(value)).replace(".", ",") : "",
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

/** Tombol pilihan cepat (preset nilai, tanggal, hari). */
export function QuickChip({
  active = false,
  onClick,
  children,
}: {
  active?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "h-8 rounded-full border px-3 text-xs font-medium tabular-nums transition-colors",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        active
          ? "border-primary bg-primary/10 text-primary"
          : "border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}

export function FieldError({ id, message }: { id?: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="text-xs font-medium text-destructive">
      {message}
    </p>
  );
}

const PERCENT_PRESETS = ["5", "10", "15", "20", "50"];
const AMOUNT_PRESETS = [2000, 5000, 10000, 25000, 50000];

export function ValueFields({
  idPrefix,
  form,
  error,
  onChange,
}: {
  idPrefix: string;
  form: DiscountValue;
  error?: string;
  onChange: (next: DiscountValue) => void;
}) {
  const percent = form.discount_type === "percentage";
  return (
    <div className="flex flex-col gap-2" data-invalid={error ? true : undefined}>
      <Label htmlFor={`${idPrefix}-value`}>Besar potongan</Label>
      <div className="flex gap-2">
        <div role="radiogroup" aria-label="Jenis potongan" className="flex shrink-0 rounded-lg border border-border bg-muted/50 p-0.5">
          {(
            [
              ["percentage", "Persen", "%"],
              ["fixed_amount", "Nominal", "Rp"],
            ] as const
          ).map(([type, name, symbol]) => (
            <label
              key={type}
              className={cn(
                "flex cursor-pointer items-center rounded-md px-3 text-sm font-medium transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
                form.discount_type === type
                  ? "bg-card text-primary shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <input
                type="radio"
                name={`${idPrefix}-type`}
                className="sr-only"
                aria-label={name}
                checked={form.discount_type === type}
                onChange={() => onChange({ ...form, discount_type: type })}
              />
              {symbol}
            </label>
          ))}
        </div>
        <div className="relative flex-1">
          {!percent && (
            <span aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
              Rp
            </span>
          )}
          {percent ? (
            <Input
              id={`${idPrefix}-value`}
              inputMode="decimal"
              autoComplete="off"
              placeholder="10"
              aria-invalid={!!error}
              value={form.percent}
              onChange={(e) => onChange({ ...form, percent: e.target.value.replace(/[^\d.,]/g, "").slice(0, 6) })}
              className="pr-9 text-base font-semibold tabular-nums"
            />
          ) : (
            <MoneyInput
              id={`${idPrefix}-value`}
              placeholder="0"
              aria-invalid={!!error}
              value={form.amount}
              onValueChange={(amount) => onChange({ ...form, amount })}
              className="pl-10 text-base font-semibold tabular-nums"
            />
          )}
          {percent && (
            <span aria-hidden className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
              %
            </span>
          )}
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {percent
          ? PERCENT_PRESETS.map((p) => (
              <QuickChip key={p} active={form.percent === p} onClick={() => onChange({ ...form, percent: p })}>
                {p}%
              </QuickChip>
            ))
          : AMOUNT_PRESETS.map((a) => (
              <QuickChip key={a} active={form.amount === a} onClick={() => onChange({ ...form, amount: a })}>
                {formatCurrency(a)}
              </QuickChip>
            ))}
      </div>
      <FieldError message={error} />
    </div>
  );
}

export function PeriodFields({
  idPrefix,
  start,
  end,
  today,
  error,
  onChange,
}: {
  idPrefix: string;
  start: string;
  end: string;
  /** Tanggal hari ini di zona waktu usaha (YYYY-MM-DD). */
  today: string;
  error?: string;
  onChange: (start: string, end: string) => void;
}) {
  const presets = [
    { label: "Hari ini saja", start: today, end: today },
    { label: "7 hari", start: today, end: addDays(today, 6) },
    { label: "30 hari", start: today, end: addDays(today, 29) },
    { label: "Sampai akhir bulan", start: today, end: endOfMonth(today) },
    { label: "Tanpa batas", start: "", end: "" },
  ];
  return (
    <div className="flex flex-col gap-2" data-invalid={error ? true : undefined}>
      <div className="flex flex-wrap gap-1.5">
        {presets.map((p) => (
          <QuickChip key={p.label} active={p.start === start && p.end === end} onClick={() => onChange(p.start, p.end)}>
            {p.label}
          </QuickChip>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${idPrefix}-start`}>Mulai tanggal</Label>
          <Input
            id={`${idPrefix}-start`}
            type="date"
            value={start}
            max={end || undefined}
            onChange={(e) => onChange(e.target.value, end)}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${idPrefix}-end`}>Sampai tanggal</Label>
          <Input
            id={`${idPrefix}-end`}
            type="date"
            value={end}
            min={start || undefined}
            aria-invalid={!!error}
            onChange={(e) => onChange(start, e.target.value)}
          />
        </div>
      </div>
      <FieldError message={error} />
      <p className="text-xs text-muted-foreground">Kosongkan bila tidak dibatasi. Tanggal akhir berlaku sampai tengah malam.</p>
    </div>
  );
}
