"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowDownLeft, ArrowUpRight, ChevronRight, Lock, ShoppingCart, Wallet } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { MoneyInput } from "@/components/ui/money-input";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton, SkeletonRegion } from "@/components/ui/skeleton";
import { CloseShiftDialog, OpenShiftDialog } from "@/components/shell/shift-dialogs";
import {
  CashBreakdown,
  DiffBadge,
  MovementList,
  SalesByMethod,
  ShiftDetailModal,
  dateTimeLabel,
  durationLabel,
  sessionDiff,
  timeLabel,
} from "@/components/cashdrawer/cashdrawer-parts";
import { apiClient, ApiError } from "@/lib/api-client";
import { formatCurrency } from "@/lib/format";
import { useCashdrawer, useCashdrawerStore } from "@/lib/hooks/use-cashdrawer";
import { useOutletStore } from "@/lib/stores/outlet-store";
import { toast } from "@/lib/stores/toast-store";
import { cn } from "@/lib/utils";
import type { CashDrawerSession, CashFlowType } from "@/lib/types";

const LAYOUT = "grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start";

export default function CashdrawerPage() {
  const activeOutletId = useOutletStore((s) => s.activeOutletId);
  const { session, refresh } = useCashdrawer();
  const [dialog, setDialog] = useState<"open" | "close" | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [flow, setFlow] = useState<CashFlowType>("cash_in");
  const formRef = useRef<HTMLDivElement>(null);
  const amountRef = useRef<HTMLInputElement>(null);

  // Ringkasan segar setiap halaman dibuka (store juga dipoll tiap menit).
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!activeOutletId) return;
    void refresh(activeOutletId).finally(() => setReady(true));
  }, [activeOutletId, refresh]);

  const isOpen = session?.status === "open";

  function startMovement(type: CashFlowType) {
    setFlow(type);
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    setTimeout(() => amountRef.current?.focus(), 150);
  }

  return (
    <Page width="full">
      {/* Aksi Buka/Tutup Shift ada di kartu shift (satu tempat, tidak dobel di header). */}
      <PageHeader
        title="Kas & Laci"
        description="Saldo laci shift berjalan, kas masuk/keluar, dan riwayat tutup shift"
      />

      {!ready ? (
        <CashdrawerSkeleton />
      ) : isOpen && session ? (
        <div className={LAYOUT}>
          <div className="flex min-w-0 flex-col gap-4">
            <ShiftHero session={session} onMovement={startMovement} onClose={() => setDialog("close")} />
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              <section className="rounded-2xl border border-border bg-card">
                <header className="flex items-baseline justify-between gap-3 border-b border-border px-4 py-3">
                  <h2 className="text-sm font-semibold">Penjualan shift ini</h2>
                  {session.summary && (
                    <span className="text-xs text-muted-foreground">
                      {session.summary.sale_count} transaksi · {formatCurrency(session.summary.sales_total)}
                    </span>
                  )}
                </header>
                {session.summary && <SalesByMethod summary={session.summary} />}
                {session.summary && session.summary.refund_count > 0 && (
                  <p className="border-t border-border px-4 py-2.5 text-xs text-muted-foreground">
                    {session.summary.refund_count} refund · {formatCurrency(session.summary.refund_total)} sudah dikurangkan
                  </p>
                )}
              </section>
              <section className="rounded-2xl border border-border bg-card">
                <header className="flex items-baseline justify-between gap-3 border-b border-border px-4 py-3">
                  <h2 className="text-sm font-semibold">Kas masuk & keluar</h2>
                  <span className="text-xs text-muted-foreground">{session.movements?.length ?? 0} catatan</span>
                </header>
                <MovementList
                  movements={session.movements ?? []}
                  empty={
                    <span>
                      Belum ada. Catat uang yang masuk/keluar laci di luar penjualan — mis. tambah uang kecil, setor ke
                      brankas, beli galon.
                    </span>
                  }
                />
              </section>
            </div>
          </div>

          <div ref={formRef} className="lg:sticky lg:top-4">
            <MovementForm
              flow={flow}
              onFlowChange={setFlow}
              amountRef={amountRef}
              expected={session.summary ? Number(session.summary.expected_balance) : null}
            />
          </div>
        </div>
      ) : (
        <ClosedState onOpen={() => setDialog("open")} />
      )}

      {ready && <ShiftHistory onSelect={setDetailId} />}

      <OpenShiftDialog open={dialog === "open"} onClose={() => setDialog(null)} />
      <CloseShiftDialog open={dialog === "close"} onClose={() => setDialog(null)} />
      <ShiftDetailModal sessionId={detailId} onClose={() => setDetailId(null)} />
    </Page>
  );
}

// Kartu utama shift berjalan: angka terpenting = uang yang seharusnya ada di laci.
function ShiftHero({
  session,
  onMovement,
  onClose,
}: {
  session: CashDrawerSession;
  onMovement: (type: CashFlowType) => void;
  onClose: () => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);
  const summary = session.summary;

  return (
    <section aria-labelledby="shift-title" className="overflow-hidden rounded-2xl border border-border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3.5">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-success/10 px-2.5 py-0.5 text-xs font-medium text-success">
            <span aria-hidden className="h-1.5 w-1.5 animate-pulse rounded-full bg-current motion-reduce:animate-none" />
            Shift berjalan
          </span>
          <h2 id="shift-title" className="text-sm text-muted-foreground">
            Dibuka {timeLabel(session.opened_at)}
            {session.opener ? ` oleh ${session.opener.name}` : ""} ·{" "}
            {durationLabel(session.opened_at, new Date(now).toISOString())}
          </h2>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 p-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="flex flex-col justify-between gap-4">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Seharusnya di laci</p>
            <p className="mt-1 text-4xl font-bold tracking-tight text-primary tabular-nums sm:text-5xl">
              {summary ? formatCurrency(summary.expected_balance) : "—"}
            </p>
            <p className="mt-1.5 text-sm text-muted-foreground">
              Uang tunai yang mestinya ada sekarang. Cocokkan dengan hitungan fisik saat tutup shift.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 [&>button]:min-w-[8.5rem] [&>button]:flex-1">
            <Button variant="outline" className="h-11 rounded-xl" onClick={() => onMovement("cash_in")}>
              <ArrowDownLeft className="h-4 w-4 text-success" /> Kas masuk
            </Button>
            <Button variant="outline" className="h-11 rounded-xl" onClick={() => onMovement("cash_out")}>
              <ArrowUpRight className="h-4 w-4 text-destructive" /> Kas keluar
            </Button>
            <Button
              variant="outline"
              className="h-11 rounded-xl border-destructive/30 text-destructive hover:bg-destructive/10 hover:text-destructive"
              onClick={onClose}
            >
              <Lock className="h-4 w-4" /> Tutup shift
            </Button>
          </div>
        </div>
        {summary && <CashBreakdown summary={summary} className="rounded-xl bg-muted/40 px-4 py-3" />}
      </div>
    </section>
  );
}

const QUICK_REASONS: Record<CashFlowType, string[]> = {
  cash_in: ["Tambah uang kecil", "Tukar uang receh", "Setoran modal"],
  cash_out: ["Setor ke brankas", "Beli galon", "Bayar parkir", "Beli plastik", "Ambil pribadi (prive)"],
};

function MovementForm({
  flow,
  onFlowChange,
  amountRef,
  expected,
}: {
  flow: CashFlowType;
  onFlowChange: (f: CashFlowType) => void;
  amountRef: React.RefObject<HTMLInputElement | null>;
  expected: number | null;
}) {
  const { addMovement } = useCashdrawer();
  const [amount, setAmount] = useState(0);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const isIn = flow === "cash_in";
  const overdraw = !isIn && expected !== null && amount > expected;

  async function handleSubmit() {
    if (amount <= 0 || !reason.trim()) {
      setError("Isi nominal (lebih dari 0) dan keterangan.");
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await addMovement(flow, Math.round(amount), reason.trim());
      toast.success(`${isIn ? "Kas masuk" : "Kas keluar"} ${formatCurrency(amount)} tercatat.`);
      setAmount(0);
      setReason("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal mencatat kas.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section aria-labelledby="movement-title" className="rounded-2xl border border-border bg-card">
      <h2 id="movement-title" className="border-b border-border px-4 py-3 text-sm font-semibold">
        Catat kas
      </h2>
      <form
        className="flex flex-col gap-4 p-4"
        onSubmit={(e) => {
          e.preventDefault();
          void handleSubmit();
        }}
      >
        {/* Jenis: segmented control */}
        <div role="radiogroup" aria-label="Jenis catatan" className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1">
          {(["cash_in", "cash_out"] as const).map((type) => {
            const active = flow === type;
            return (
              <button
                key={type}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => onFlowChange(type)}
                className={cn(
                  "flex h-9 items-center justify-center gap-1.5 rounded-lg text-sm font-medium transition-colors",
                  active ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {type === "cash_in" ? (
                  <ArrowDownLeft className={cn("h-4 w-4", active && "text-success")} />
                ) : (
                  <ArrowUpRight className={cn("h-4 w-4", active && "text-destructive")} />
                )}
                {type === "cash_in" ? "Kas masuk" : "Kas keluar"}
              </button>
            );
          })}
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="movement-amount">Nominal</Label>
          <div className="relative">
            <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground">Rp</span>
            <MoneyInput
              ref={amountRef}
              id="movement-amount"
              value={amount}
              onValueChange={(v) => setAmount(v)}
              onFocus={(e) => e.currentTarget.select()}
              placeholder="0"
              className="h-12 rounded-xl pl-11 text-right text-lg font-semibold tabular-nums"
            />
          </div>
          {overdraw && (
            <p className="text-xs text-warning">
              Melebihi uang yang seharusnya ada di laci ({formatCurrency(expected ?? 0)}).
            </p>
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="movement-reason">Keterangan</Label>
          <input
            id="movement-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={150}
            placeholder={isIn ? "Mis. tambah uang kecil dari owner" : "Mis. setor ke brankas"}
            className="h-10 w-full rounded-xl border border-input bg-card px-3 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
          />
          <div className="flex flex-wrap gap-1.5">
            {QUICK_REASONS[flow].map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setReason(r)}
                className={cn(
                  "rounded-full border px-2.5 py-1 text-xs transition-colors",
                  reason === r
                    ? "border-primary bg-primary/5 text-primary"
                    : "border-border text-muted-foreground hover:border-primary/40 hover:text-foreground",
                )}
              >
                {r}
              </button>
            ))}
          </div>
        </div>

        {error && <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
        <Button type="submit" className="h-11 rounded-xl" disabled={submitting || amount <= 0 || !reason.trim()}>
          {submitting
            ? "Menyimpan..."
            : `Catat ${isIn ? "kas masuk" : "kas keluar"}${amount > 0 ? ` · ${formatCurrency(amount)}` : ""}`}
        </Button>
      </form>
    </section>
  );
}

function ClosedState({ onOpen }: { onOpen: () => void }) {
  return (
    <section className="flex flex-col items-center gap-4 rounded-2xl border border-dashed border-border bg-card/60 px-6 py-12 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <Wallet aria-hidden className="h-7 w-7" />
      </span>
      <div className="max-w-md">
        <h2 className="text-lg font-semibold">Laci belum dibuka</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Buka shift dengan menghitung uang awal di laci. Selama shift berjalan, penjualan tunai dan kas masuk/keluar
          dihitung otomatis supaya saat tutup shift langsung terlihat ada selisih atau tidak.
        </p>
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        <Button size="lg" className="h-11 rounded-xl" onClick={onOpen}>
          <Wallet className="h-4 w-4" /> Buka Shift
        </Button>
        <Link href="/transactions" className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-11 rounded-xl")}>
          <ShoppingCart className="h-4 w-4" /> Ke Kasir
        </Link>
      </div>
    </section>
  );
}

// md+: tabel; ponsel: baris ringkas.
const HISTORY_COLS =
  "md:grid md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_7.5rem_7.5rem_7.5rem_9.5rem_1rem] md:items-center md:gap-4";
const PAGE = 10;

function ShiftHistory({ onSelect }: { onSelect: (id: string) => void }) {
  const activeOutletId = useOutletStore((s) => s.activeOutletId);
  const currentSession = useCashdrawerStore((s) => s.session);
  const [history, setHistory] = useState<CashDrawerSession[] | null>(null);
  const [visible, setVisible] = useState(PAGE);

  useEffect(() => {
    if (!activeOutletId) return;
    apiClient
      .get<CashDrawerSession[]>(`/cashdrawer/history?outlet_id=${activeOutletId}`)
      .then(setHistory)
      .catch(() => setHistory([]));
  }, [activeOutletId, currentSession?.id, currentSession?.status]);

  const closed = useMemo(() => (history ?? []).filter((s) => s.status === "closed"), [history]);
  const diffs = closed.map(sessionDiff).filter((d): d is number => d !== null);
  const mismatches = diffs.filter((d) => d !== 0).length;

  if (history === null) {
    return (
      <SkeletonRegion label="Memuat riwayat shift" className="rounded-2xl border border-border bg-card">
        <div className="border-b border-border px-4 py-3">
          <Skeleton className="h-4 w-28" />
        </div>
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="flex items-center justify-between gap-3 border-b border-border px-4 py-3.5 last:border-0">
            <Skeleton className="h-3.5 w-40" />
            <Skeleton className="h-5 w-20 rounded-full" />
          </div>
        ))}
      </SkeletonRegion>
    );
  }
  if (closed.length === 0) return null;

  return (
    <section aria-labelledby="history-title" className="overflow-hidden rounded-2xl border border-border bg-card">
      <header className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border px-4 py-3">
        <h2 id="history-title" className="text-sm font-semibold">
          Riwayat shift
        </h2>
        <span className="text-xs text-muted-foreground">
          {closed.length} shift · {mismatches === 0 ? "semua pas" : `${mismatches} ada selisih`}
        </span>
      </header>
      <div
        aria-hidden
        className={cn("hidden border-b border-border bg-muted/30 px-4 py-2.5 text-xs font-medium text-muted-foreground", HISTORY_COLS)}
      >
        <span>Shift</span>
        <span>Kasir</span>
        <span className="text-right">Saldo awal</span>
        <span className="text-right">Seharusnya</span>
        <span className="text-right">Dihitung</span>
        <span className="text-right">Selisih</span>
        <span />
      </div>
      <ul className="divide-y divide-border">
        {closed.slice(0, visible).map((s) => {
          const diff = sessionDiff(s);
          const people = [s.opener?.name, s.closer?.name].filter(Boolean);
          const who = [...new Set(people)].join(" → ") || "—";
          return (
            <li key={s.id}>
              <button
                type="button"
                onClick={() => onSelect(s.id)}
                className={cn(
                  "flex w-full items-center gap-3 px-4 py-3 text-left text-sm transition-colors hover:bg-muted/40 focus-visible:bg-muted/40 focus-visible:outline-none",
                  HISTORY_COLS,
                )}
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{dateTimeLabel(s.opened_at)}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    s/d {s.closed_at ? timeLabel(s.closed_at) : "—"} · {durationLabel(s.opened_at, s.closed_at)}
                    <span className="md:hidden"> · {who}</span>
                  </span>
                </span>
                <span className="hidden truncate md:block">{who}</span>
                <span className="hidden text-right tabular-nums text-muted-foreground md:block">
                  {formatCurrency(s.opening_balance)}
                </span>
                <span className="hidden text-right tabular-nums md:block">
                  {s.expected_balance !== null ? formatCurrency(s.expected_balance) : "—"}
                </span>
                <span className="hidden text-right font-semibold tabular-nums md:block">
                  {s.closing_balance !== null ? formatCurrency(s.closing_balance) : "—"}
                </span>
                <span className="shrink-0 text-right">
                  <DiffBadge diff={diff} />
                </span>
                <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-muted-foreground" />
              </button>
            </li>
          );
        })}
      </ul>
      {closed.length > visible && (
        <div className="border-t border-border px-4 py-2.5 text-center">
          <button
            type="button"
            onClick={() => setVisible((v) => v + PAGE)}
            className="text-sm font-medium text-primary hover:underline"
          >
            Tampilkan {Math.min(PAGE, closed.length - visible)} shift lagi
          </button>
        </div>
      )}
    </section>
  );
}

function CashdrawerSkeleton() {
  return (
    <SkeletonRegion label="Memuat laci" className={LAYOUT}>
      <div className="flex flex-col gap-4">
        <div className="rounded-2xl border border-border bg-card">
          <div className="flex items-center gap-3 border-b border-border px-5 py-3.5">
            <Skeleton className="h-5 w-28 rounded-full" />
            <Skeleton className="h-3.5 w-56" />
          </div>
          <div className="grid grid-cols-1 gap-5 p-5 md:grid-cols-2">
            <div className="flex flex-col gap-3">
              <Skeleton className="h-3 w-32" />
              <Skeleton className="h-12 w-56" />
              <Skeleton className="h-3.5 w-full" />
              <div className="mt-2 grid grid-cols-3 gap-2">
                <Skeleton className="h-11 rounded-xl" />
                <Skeleton className="h-11 rounded-xl" />
                <Skeleton className="h-11 rounded-xl" />
              </div>
            </div>
            <div className="flex flex-col gap-2.5 rounded-xl bg-muted/40 px-4 py-3">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="flex justify-between">
                  <Skeleton className="h-3.5 w-24" />
                  <Skeleton className="h-3.5 w-20" />
                </div>
              ))}
            </div>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {Array.from({ length: 2 }).map((_, i) => (
            <div key={i} className="rounded-2xl border border-border bg-card">
              <div className="border-b border-border px-4 py-3">
                <Skeleton className="h-4 w-36" />
              </div>
              <div className="flex flex-col gap-4 p-4">
                {Array.from({ length: 3 }).map((__, j) => (
                  <div key={j} className="flex items-center gap-3">
                    <Skeleton className="h-9 w-9 rounded-lg" />
                    <div className="flex flex-1 flex-col gap-1.5">
                      <Skeleton className="h-3.5 w-1/2" />
                      <Skeleton className="h-1.5 w-full rounded-full" />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className="rounded-2xl border border-border bg-card">
        <div className="border-b border-border px-4 py-3">
          <Skeleton className="h-4 w-20" />
        </div>
        <div className="flex flex-col gap-4 p-4">
          <Skeleton className="h-11 rounded-xl" />
          <Skeleton className="h-12 rounded-xl" />
          <Skeleton className="h-10 rounded-xl" />
          <Skeleton className="h-11 rounded-xl" />
        </div>
      </div>
    </SkeletonRegion>
  );
}
