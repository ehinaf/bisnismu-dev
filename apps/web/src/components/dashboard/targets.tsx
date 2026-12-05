"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { MoneyInput } from "@/components/ui/money-input";
import { SkeletonFields, SkeletonRegion } from "@/components/ui/skeleton";
import { apiClient, ApiError } from "@/lib/api-client";
import { formatCurrency } from "@/lib/format";
import { toast } from "@/lib/stores/toast-store";
import { cn } from "@/lib/utils";
import type { DashboardOverview, DashboardTarget, DashboardTargetProgress } from "@/lib/types";

function Progress({
  label,
  progress,
  expected,
  note,
}: {
  label: string;
  progress: DashboardTargetProgress;
  /** Persentase waktu yang sudah berlalu (target bulanan). */
  expected?: number;
  note: string;
}) {
  const target = Number(progress.target);
  const actual = Number(progress.actual);
  const percent = target > 0 ? Math.floor((actual / target) * 100) : 0;
  const done = actual >= target;
  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-border bg-card p-4">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm font-medium">{label}</p>
        <p className={cn("text-sm font-semibold tabular-nums", done && "text-success")}>{percent}%</p>
      </div>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.min(100, Math.max(0, percent))}
        className="relative h-2.5 overflow-hidden rounded-full bg-muted"
      >
        <div
          className={cn("h-full rounded-full", done ? "bg-success" : "bg-primary")}
          style={{ width: `${Math.min(100, Math.max(0, percent))}%` }}
        />
        {expected !== undefined && !done && (
          <span aria-hidden className="absolute inset-y-0 w-0.5 bg-foreground/50" style={{ left: `${expected}%` }} />
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        <span className="font-medium tabular-nums text-foreground">{formatCurrency(actual)}</span> dari{" "}
        {formatCurrency(target)}
        {done ? " · tercapai" : ` · kurang ${formatCurrency(target - actual)}`}
      </p>
      <p className="text-xs text-muted-foreground">{note}</p>
    </div>
  );
}

export function TargetCards({ targets }: { targets: DashboardOverview["targets"] }) {
  const { daily, monthly, day_of_month: day, days_in_month: days } = targets;
  if (!daily && !monthly) return null;
  const outletNote = (p: DashboardTargetProgress) => (p.outlet_count > 1 ? `Gabungan ${p.outlet_count} outlet. ` : "");
  const expected = Math.round((day / days) * 100);
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
      {daily && <Progress label="Target hari ini" progress={daily} note={`${outletNote(daily)}Dihitung sampai saat ini.`} />}
      {monthly && (
        <Progress
          label="Target bulan ini"
          progress={monthly}
          expected={expected}
          note={`${outletNote(monthly)}Hari ke-${day} dari ${days} — garis menandai ${expected}% waktu berjalan.`}
        />
      )}
    </div>
  );
}

type Draft = Record<string, { daily: number; monthly: number }>;

export function TargetModal({ onSaved, onClose }: { onSaved: () => void; onClose: () => void }) {
  const [rows, setRows] = useState<DashboardTarget[] | null>(null);
  const [draft, setDraft] = useState<Draft>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    apiClient
      .get<DashboardTarget[]>("/dashboard/targets")
      .then((result) => {
        setRows(result);
        setDraft(
          Object.fromEntries(
            result.map((r) => [r.outlet_id, { daily: Number(r.daily_amount ?? 0), monthly: Number(r.monthly_amount ?? 0) }]),
          ),
        );
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : "Gagal memuat target."));
  }, []);

  async function save() {
    if (!rows) return;
    setSaving(true);
    setError(null);
    try {
      for (const row of rows) {
        const value = draft[row.outlet_id];
        if (value.daily === Number(row.daily_amount ?? 0) && value.monthly === Number(row.monthly_amount ?? 0)) continue;
        await apiClient.put(`/dashboard/targets/${row.outlet_id}`, {
          daily_amount: value.daily || null,
          monthly_amount: value.monthly || null,
        });
      }
      toast.success("Target omzet disimpan.");
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal menyimpan target.");
    } finally {
      setSaving(false);
    }
  }

  const set = (id: string, key: "daily" | "monthly", value: number) =>
    setDraft((all) => ({ ...all, [id]: { ...all[id], [key]: value } }));

  return (
    <Modal
      open
      onClose={() => !saving && onClose()}
      title="Target omzet"
      description="Kosongkan bila tidak ingin memakai target."
      className="sm:max-w-lg"
    >
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!saving) void save();
        }}
      >
        {rows === null ? (
          !error && (
            <SkeletonRegion label="Memuat target">
              <SkeletonFields count={2} columns={2} />
            </SkeletonRegion>
          )
        ) : (
          rows.map((row) => (
            <fieldset key={row.outlet_id} className="flex flex-col gap-2">
              <legend className="mb-2 text-sm font-semibold">{row.outlet_name}</legend>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {(
                  [
                    ["daily", "Per hari (Rp)"],
                    ["monthly", "Per bulan (Rp)"],
                  ] as const
                ).map(([key, label]) => (
                  <div key={key} className="flex flex-col gap-1.5">
                    <Label htmlFor={`target-${row.outlet_id}-${key}`}>{label}</Label>
                    <MoneyInput
                      id={`target-${row.outlet_id}-${key}`}
                      placeholder="Tanpa target"
                      value={draft[row.outlet_id]?.[key] ?? 0}
                      onValueChange={(v) => set(row.outlet_id, key, v)}
                    />
                  </div>
                ))}
              </div>
            </fieldset>
          ))
        )}
        {error && (
          <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" disabled={saving} onClick={onClose}>
            Batal
          </Button>
          <Button type="submit" disabled={saving || !rows}>
            {saving ? "Menyimpan..." : "Simpan target"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
