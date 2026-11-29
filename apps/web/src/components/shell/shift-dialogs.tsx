"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CircleCheck, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { MoneyInput } from "@/components/ui/money-input";
import { Skeleton } from "@/components/ui/skeleton";
import { CashBreakdown, DiffBadge, durationLabel, sessionDiff, timeLabel } from "@/components/cashdrawer/cashdrawer-parts";
import { apiClient, ApiError } from "@/lib/api-client";
import { formatCurrency } from "@/lib/format";
import { subtractMoney } from "@/lib/money";
import { useCashdrawer } from "@/lib/hooks/use-cashdrawer";
import { useOpenOrdersCount } from "@/lib/hooks/use-open-orders-count";
import { useOutletStore } from "@/lib/stores/outlet-store";
import { toast } from "@/lib/stores/toast-store";
import { cn } from "@/lib/utils";
import type { CashDrawerSession } from "@/lib/types";

const OPENING_PRESETS = [100_000, 200_000, 300_000, 500_000];

function MoneyField({
  id,
  value,
  onChange,
  autoFocus,
}: {
  id: string;
  value: number | null;
  onChange: (v: number | null) => void;
  autoFocus?: boolean;
}) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-base text-muted-foreground">Rp</span>
      <MoneyInput
        id={id}
        value={value ?? 0}
        onValueChange={(v) => onChange(v)}
        onFocus={(e) => e.currentTarget.select()}
        placeholder="0"
        autoFocus={autoFocus}
        className="h-14 rounded-xl pl-12 text-right text-2xl font-bold tabular-nums"
      />
    </div>
  );
}

function Chip({ active, onClick, children }: { active?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "h-9 rounded-lg border px-3 text-sm font-medium tabular-nums transition-colors",
        active
          ? "border-primary bg-primary text-primary-foreground"
          : "border-border bg-card hover:border-primary/40 hover:bg-muted/60",
      )}
    >
      {children}
    </button>
  );
}

export function OpenShiftDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const activeOutletId = useOutletStore((s) => s.activeOutletId);
  const { openDrawer } = useCashdrawer();
  const [balance, setBalance] = useState<number | null>(null);
  const [lastClosing, setLastClosing] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Usulan saldo awal: uang yang ditinggal di laci saat shift terakhir ditutup.
  useEffect(() => {
    if (!open || !activeOutletId) return;
    setBalance(null);
    setError(null);
    apiClient
      .get<CashDrawerSession[]>(`/cashdrawer/history?outlet_id=${activeOutletId}`)
      .then((list) => {
        const last = list.find((s) => s.status === "closed" && s.closing_balance !== null);
        setLastClosing(last ? Number(last.closing_balance) : null);
      })
      .catch(() => setLastClosing(null));
  }, [open, activeOutletId]);

  async function handleSubmit() {
    if (!activeOutletId) return;
    setError(null);
    setSubmitting(true);
    try {
      await openDrawer(activeOutletId, balance ?? 0);
      toast.success(`Shift dibuka dengan saldo awal ${formatCurrency(balance ?? 0)}.`);
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal membuka shift.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal open={open} onClose={() => !submitting && onClose()} title="Buka Shift" description="Hitung uang di laci sebelum mulai berjualan.">
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void handleSubmit();
        }}
      >
        <div className="flex flex-col gap-2">
          <Label htmlFor="opening-balance">Saldo awal laci (uang kembalian)</Label>
          <MoneyField id="opening-balance" value={balance} onChange={setBalance} autoFocus />
          <div className="flex flex-wrap gap-2">
            {lastClosing !== null && lastClosing > 0 && (
              <Chip active={balance === lastClosing} onClick={() => setBalance(lastClosing)}>
                Sisa shift lalu {formatCurrency(lastClosing)}
              </Chip>
            )}
            {OPENING_PRESETS.filter((v) => v !== lastClosing).map((v) => (
              <Chip key={v} active={balance === v} onClick={() => setBalance(v)}>
                {formatCurrency(v)}
              </Chip>
            ))}
          </div>
        </div>
        <p className="flex items-start gap-2 rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
          <Info aria-hidden className="mt-px h-3.5 w-3.5 shrink-0" />
          Penjualan tunai, kas masuk/keluar, dan refund selama shift dihitung otomatis dari saldo ini.
        </p>
        {error && <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
        <Button type="submit" size="lg" className="h-12 rounded-xl" disabled={submitting || !activeOutletId}>
          {submitting ? "Memproses..." : `Buka Shift · ${formatCurrency(balance ?? 0)}`}
        </Button>
      </form>
    </Modal>
  );
}

export function CloseShiftDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const activeOutletId = useOutletStore((s) => s.activeOutletId);
  const { session, closeDrawer, refresh } = useCashdrawer();
  const { count: heldCount } = useOpenOrdersCount();
  const [counted, setCounted] = useState<number | null>(null);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [closed, setClosed] = useState<CashDrawerSession | null>(null);

  // Angka seharusnya harus segar (penjualan terakhir) sebelum kasir menghitung.
  useEffect(() => {
    if (!open || !activeOutletId) return;
    setCounted(null);
    setNotes("");
    setError(null);
    setClosed(null);
    setRefreshing(true);
    void refresh(activeOutletId).finally(() => setRefreshing(false));
  }, [open, activeOutletId, refresh]);

  const summary = session?.summary;
  const expected = summary ? Number(summary.expected_balance) : null;
  const diff = counted !== null && expected !== null ? subtractMoney(counted, expected) : null;

  async function handleSubmit() {
    if (counted === null) {
      setError("Isi jumlah uang yang dihitung di laci.");
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const result = await closeDrawer(counted, notes.trim() || undefined);
      setClosed(result);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal menutup shift.");
    } finally {
      setSubmitting(false);
    }
  }

  // Hasil tutup shift: angka final dari server.
  if (closed) {
    const finalDiff = sessionDiff(closed);
    return (
      <Modal open={open} onClose={onClose} title="Shift ditutup">
        <div className="flex flex-col items-center gap-4 text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-success/10 text-success">
            <CircleCheck aria-hidden className="h-8 w-8" />
          </span>
          <div>
            <p className="text-lg font-semibold">Laci sudah ditutup</p>
            <p className="mt-1 text-sm text-muted-foreground">
              {timeLabel(closed.opened_at)} – {closed.closed_at ? timeLabel(closed.closed_at) : ""} ·{" "}
              {durationLabel(closed.opened_at, closed.closed_at)}
            </p>
          </div>
          <dl className="flex w-full flex-col gap-1.5 rounded-xl bg-muted/50 px-4 py-3 text-left text-sm">
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Seharusnya</dt>
              <dd className="tabular-nums">{formatCurrency(closed.expected_balance ?? 0)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Dihitung</dt>
              <dd className="font-semibold tabular-nums">{formatCurrency(closed.closing_balance ?? 0)}</dd>
            </div>
            <div className="mt-1 flex items-center justify-between border-t border-border pt-2">
              <dt className="font-medium">Selisih</dt>
              <dd>
                <DiffBadge diff={finalDiff} />
              </dd>
            </div>
          </dl>
          <div className="grid w-full grid-cols-2 gap-2">
            <Link
              href="/cashdrawer"
              onClick={onClose}
              className="inline-flex h-11 items-center justify-center rounded-xl border border-input bg-card text-sm font-medium hover:bg-accent"
            >
              Riwayat shift
            </Link>
            <Button className="h-11 rounded-xl" onClick={onClose} autoFocus>
              Selesai
            </Button>
          </div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      open={open}
      onClose={() => !submitting && onClose()}
      title="Tutup Shift"
      description={
        session
          ? `Dibuka ${timeLabel(session.opened_at)}${session.opener ? ` oleh ${session.opener.name}` : ""} · ${durationLabel(session.opened_at)}`
          : undefined
      }
      className="sm:max-w-lg"
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void handleSubmit();
        }}
      >
        <section className="rounded-xl border border-border px-4 py-3">
          {summary && !refreshing ? (
            <CashBreakdown summary={summary} />
          ) : (
            <div className="flex flex-col gap-2" aria-busy="true">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="flex justify-between">
                  <Skeleton className="h-3.5 w-24" />
                  <Skeleton className="h-3.5 w-20" />
                </div>
              ))}
            </div>
          )}
        </section>

        <div className="flex flex-col gap-2">
          <Label htmlFor="closing-balance">Uang yang dihitung di laci</Label>
          <MoneyField id="closing-balance" value={counted} onChange={setCounted} autoFocus />
          {expected !== null && (
            <div className="flex flex-wrap gap-2">
              <Chip active={counted === expected} onClick={() => setCounted(expected)}>
                Sama dengan seharusnya · {formatCurrency(expected)}
              </Chip>
            </div>
          )}
        </div>

        {/* Selisih langsung terlihat sebelum menutup */}
        {diff !== null && (
          <div
            role="status"
            className={cn(
              "flex items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-sm",
              diff === 0
                ? "border-success/25 bg-success/10"
                : diff > 0
                  ? "border-info/25 bg-info/10"
                  : "border-destructive/25 bg-destructive/10",
            )}
          >
            <span className="font-medium">
              {diff === 0 ? "Pas — tidak ada selisih" : diff > 0 ? "Uang di laci lebih" : "Uang di laci kurang"}
            </span>
            <DiffBadge diff={diff} />
          </div>
        )}

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="closing-notes">
            Catatan {diff !== null && diff !== 0 ? <span className="text-destructive">(jelaskan selisihnya)</span> : "(opsional)"}
          </Label>
          <textarea
            id="closing-notes"
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={diff !== null && diff !== 0 ? "Mis. salah kembalian ke pelanggan, uang receh dipakai beli galon…" : "Mis. serah terima ke shift malam"}
            className="w-full resize-none rounded-lg border border-input bg-card px-3 py-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>

        {heldCount > 0 && (
          <p className="flex items-start gap-2 rounded-lg bg-warning/10 px-3 py-2 text-xs">
            <Info aria-hidden className="mt-px h-3.5 w-3.5 shrink-0 text-warning" />
            <span>
              {heldCount} order masih ditahan. Pembayarannya nanti tercatat di shift yang sedang buka saat dibayar.
            </span>
          </p>
        )}

        {error && <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
        <div className="grid grid-cols-[auto_1fr] gap-2">
          <Button type="button" variant="outline" className="h-12 rounded-xl" onClick={onClose} disabled={submitting}>
            Batal
          </Button>
          <Button type="submit" variant="destructive" className="h-12 rounded-xl" disabled={submitting || !session || counted === null}>
            {submitting ? "Memproses..." : "Tutup Shift"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
