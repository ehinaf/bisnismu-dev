"use client";

import { useEffect, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, NotebookPen, StickyNote, Wallet } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Skeleton } from "@/components/ui/skeleton";
import { apiClient, ApiError } from "@/lib/api-client";
import { CHANNEL_ICONS } from "@/lib/payment-channels";
import { formatCurrency } from "@/lib/format";
import { subtractMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { CashDrawerMovement, CashDrawerSession, CashDrawerSummary } from "@/lib/types";

export const timeLabel = (iso: string) =>
  new Date(iso).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });

export const dateTimeLabel = (iso: string) =>
  new Date(iso).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** Lama shift: "5 j 12 mnt". */
export function durationLabel(fromIso: string, toIso?: string | null): string {
  const minutes = Math.max(0, Math.floor(((toIso ? Date.parse(toIso) : Date.now()) - Date.parse(fromIso)) / 60000));
  if (minutes < 60) return `${minutes} mnt`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} j ${m} mnt` : `${h} j`;
}

/** Selisih = uang dihitung − seharusnya (positif = lebih). null bila belum ditutup. */
export function sessionDiff(s: CashDrawerSession): number | null {
  if (s.closing_balance === null || s.expected_balance === null) return null;
  return subtractMoney(s.closing_balance, s.expected_balance);
}

/** Selisih kas: teks + warna (pas = hijau, lebih = biru, kurang = merah). */
export function DiffBadge({ diff, className }: { diff: number | null; className?: string }) {
  if (diff === null) return <span className={cn("text-muted-foreground", className)}>—</span>;
  const tone = diff === 0 ? "bg-success/10 text-success" : diff > 0 ? "bg-info/10 text-info" : "bg-destructive/10 text-destructive";
  const label = diff === 0 ? "Pas" : `${diff > 0 ? "Lebih" : "Kurang"} ${formatCurrency(Math.abs(diff))}`;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium tabular-nums",
        tone,
        className,
      )}
    >
      <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current" />
      {label}
    </span>
  );
}

/** Rumus saldo seharusnya, baris demi baris (pola nota). */
export function CashBreakdown({ summary, className }: { summary: CashDrawerSummary; className?: string }) {
  const rows: Array<[string, string, "+" | "−" | ""]> = [
    ["Saldo awal", summary.opening_balance, ""],
    ["Penjualan tunai", summary.cash_sales, "+"],
    ["Kas masuk", summary.cash_in, "+"],
    ["Kas keluar", summary.cash_out, "−"],
  ];
  return (
    <dl className={cn("flex flex-col gap-1.5 text-sm", className)}>
      {rows.map(([label, value, sign]) => (
        <div key={label} className="flex items-baseline justify-between gap-3">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="tabular-nums">
            {sign && Number(value) !== 0 ? `${sign} ` : ""}
            {formatCurrency(String(value).replace(/^-/, ""))}
          </dd>
        </div>
      ))}
      <div className="mt-1 flex items-baseline justify-between gap-3 border-t border-border pt-2">
        <dt className="font-semibold">Seharusnya di laci</dt>
        <dd className="text-base font-bold tabular-nums">{formatCurrency(summary.expected_balance)}</dd>
      </div>
    </dl>
  );
}

/** Penjualan per metode bayar dengan batang porsi. */
export function SalesByMethod({ summary }: { summary: CashDrawerSummary }) {
  const rows = summary.by_method.filter((r) => Number(r.total) !== 0);
  const max = Math.max(1, ...rows.map((r) => Math.abs(Number(r.total))));
  if (rows.length === 0) {
    return <p className="px-4 py-6 text-center text-sm text-muted-foreground">Belum ada penjualan di shift ini.</p>;
  }
  return (
    <ul className="flex flex-col gap-3 px-4 py-4">
      {rows.map((r) => {
        const Icon = r.channel_type === "receivable" ? NotebookPen : (CHANNEL_ICONS[r.channel_type] ?? Wallet);
        const receivable = r.channel_type === "receivable";
        return (
          <li key={`${r.channel_type}:${r.name}`} className="flex items-center gap-3">
            <span
              aria-hidden
              className={cn(
                "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg",
                receivable ? "bg-warning/10 text-warning" : "bg-primary/10 text-primary",
              )}
            >
              <Icon className="h-[18px] w-[18px]" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="truncate font-medium">
                  {r.name}
                  <span className="ml-1.5 text-xs font-normal text-muted-foreground">{r.count}×</span>
                </span>
                <span className="shrink-0 font-semibold tabular-nums">{formatCurrency(r.total)}</span>
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
                <div
                  className={cn("h-full rounded-full", receivable ? "bg-warning" : "bg-primary")}
                  style={{ width: `${Math.max(2, (Math.abs(Number(r.total)) / max) * 100)}%` }}
                />
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function MovementList({ movements, empty }: { movements: CashDrawerMovement[]; empty?: React.ReactNode }) {
  if (movements.length === 0) {
    return <div className="px-4 py-6 text-center text-sm text-muted-foreground">{empty ?? "Belum ada kas masuk/keluar."}</div>;
  }
  return (
    <ul className="divide-y divide-border">
      {movements.map((m) => {
        const isIn = m.flow_type === "cash_in";
        return (
          <li key={m.id} className="flex items-center gap-3 px-4 py-3">
            <span
              aria-hidden
              className={cn(
                "flex h-9 w-9 shrink-0 items-center justify-center rounded-full",
                isIn ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive",
              )}
            >
              {isIn ? <ArrowDownLeft className="h-4 w-4" /> : <ArrowUpRight className="h-4 w-4" />}
            </span>
            <div className="min-w-0 flex-1 leading-tight">
              <p className="truncate text-sm font-medium">{m.reason}</p>
              <p className="mt-0.5 truncate text-xs text-muted-foreground">
                {isIn ? "Kas masuk" : "Kas keluar"} · {timeLabel(m.created_at)}
                {m.creator ? ` · ${m.creator.name}` : ""}
              </p>
            </div>
            <span className={cn("shrink-0 text-sm font-semibold tabular-nums", isIn ? "text-success" : "text-destructive")}>
              {isIn ? "+" : "−"} {formatCurrency(m.amount)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** Detail satu shift (dari tabel riwayat): rumus saldo, per metode, kas masuk/keluar, catatan. */
export function ShiftDetailModal({ sessionId, onClose }: { sessionId: string | null; onClose: () => void }) {
  const [session, setSession] = useState<CashDrawerSession | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!sessionId) return;
    setSession(null);
    setError(null);
    apiClient
      .get<CashDrawerSession>(`/cashdrawer/${sessionId}`)
      .then(setSession)
      .catch((err) => setError(err instanceof ApiError ? err.message : "Gagal memuat detail shift."));
  }, [sessionId]);

  const diff = session ? sessionDiff(session) : null;

  return (
    <Modal
      open={!!sessionId}
      onClose={onClose}
      title="Detail shift"
      description={
        session
          ? `${dateTimeLabel(session.opened_at)}${session.closed_at ? ` – ${timeLabel(session.closed_at)}` : " · masih berjalan"} · ${durationLabel(session.opened_at, session.closed_at)}`
          : "Memuat…"
      }
      className="sm:max-w-2xl"
      bodyClassName="p-0"
    >
      {error ? (
        <p className="p-5 text-sm text-destructive">{error}</p>
      ) : !session || !session.summary ? (
        <div className="flex flex-col gap-3 p-5" aria-busy="true">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="flex justify-between">
              <Skeleton className="h-3.5 w-28" />
              <Skeleton className="h-3.5 w-20" />
            </div>
          ))}
        </div>
      ) : (
        <div className="flex flex-col">
          <div className="grid gap-5 p-5 md:grid-cols-2">
            <section className="flex flex-col gap-3">
              <h3 className="text-sm font-semibold">Uang di laci</h3>
              <CashBreakdown summary={session.summary} />
              {session.status === "closed" && (
                <dl className="flex flex-col gap-1.5 rounded-xl bg-muted/50 px-3 py-2.5 text-sm">
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">Dihitung saat tutup</dt>
                    <dd className="font-semibold tabular-nums">{formatCurrency(session.closing_balance ?? 0)}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-muted-foreground">Selisih</dt>
                    <dd>
                      <DiffBadge diff={diff} />
                    </dd>
                  </div>
                </dl>
              )}
            </section>
            <section className="flex flex-col gap-1">
              <h3 className="text-sm font-semibold">
                Penjualan · {session.summary.sale_count} transaksi · {formatCurrency(session.summary.sales_total)}
              </h3>
              <div className="-mx-4">
                <SalesByMethod summary={session.summary} />
              </div>
            </section>
          </div>
          <div className="border-t border-border">
            <h3 className="px-5 pb-1 pt-4 text-sm font-semibold">Kas masuk & keluar</h3>
            <div className="[&_li]:px-5">
              <MovementList movements={session.movements ?? []} />
            </div>
          </div>
          <dl className="grid gap-2 border-t border-border px-5 py-4 text-sm sm:grid-cols-2">
            <div className="flex justify-between gap-3 sm:flex-col sm:justify-start sm:gap-0.5">
              <dt className="text-muted-foreground">Dibuka oleh</dt>
              <dd className="font-medium">{session.opener?.name ?? "—"}</dd>
            </div>
            <div className="flex justify-between gap-3 sm:flex-col sm:justify-start sm:gap-0.5">
              <dt className="text-muted-foreground">Ditutup oleh</dt>
              <dd className="font-medium">{session.closer?.name ?? (session.status === "open" ? "Masih berjalan" : "—")}</dd>
            </div>
          </dl>
          {session.notes && (
            <div className="mx-5 mb-5 flex items-start gap-2 rounded-lg bg-warning/10 px-3 py-2.5 text-sm">
              <StickyNote aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
              <p className="whitespace-pre-line">{session.notes}</p>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
