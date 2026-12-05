"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { MessageCircle, Plus, RefreshCw, Target } from "lucide-react";
import { ActivityPanel } from "@/components/dashboard/activity-panel";
import { AttentionPanel } from "@/components/dashboard/attention-panel";
import { OutletsPanel, StaffPanel } from "@/components/dashboard/breakdown-panels";
import { DrawersPanel } from "@/components/dashboard/drawers-panel";
import { SalesChart, type SalesBar } from "@/components/dashboard/sales-chart";
import { TargetCards, TargetModal } from "@/components/dashboard/targets";
import { SetupChecklist } from "@/components/help/setup-checklist";
import { DeltaBadge } from "@/components/reports/delta-badge";
import { Panel, PanelLink, PaymentMethodList, TopItemsList } from "@/components/reports/report-panels";
import { Button, buttonVariants } from "@/components/ui/button";
import { ErrorBanner } from "@/components/ui/error-banner";
import { FilterChips } from "@/components/ui/filter-chips";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { Select } from "@/components/ui/select";
import { Skeleton, SkeletonCard, SkeletonRegion, SkeletonStatCards } from "@/components/ui/skeleton";
import { StatCard } from "@/components/ui/stat-card";
import { apiClient, ApiError } from "@/lib/api-client";
import { getUser } from "@/lib/auth";
import { COMPARISON_LABELS, PERIODS, summaryMessage } from "@/lib/dashboard";
import { getDeviceBusiness } from "@/lib/device";
import { formatCurrency, formatPercent } from "@/lib/format";
import { useManagementGuard } from "@/lib/hooks/use-management-guard";
import { compare, share } from "@/lib/reports";
import { useOutletStore } from "@/lib/stores/outlet-store";
import { whatsAppLink } from "@/lib/whatsapp";
import type { DashboardAttention, DashboardOverview, DashboardPeriod } from "@/lib/types";

const SCOPE_KEY = "bisnismu-dashboard-scope";
const REFRESH_MS = 60_000;
const ALL = "all";

function readScope() {
  try {
    return localStorage.getItem(SCOPE_KEY);
  } catch {
    return null;
  }
}

export default function DashboardPage() {
  const ready = useManagementGuard();
  const outlets = useOutletStore((s) => s.outlets);
  const activeOutlets = outlets.filter((o) => o.is_active);
  const [period, setPeriod] = useState<DashboardPeriod>("today");
  const [picked, setPicked] = useState<string | null>(null);
  const [data, setData] = useState<DashboardOverview | null>(null);
  const [attention, setAttention] = useState<DashboardAttention | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attentionError, setAttentionError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [editingTargets, setEditingTargets] = useState(false);
  const latest = useRef(0);

  useEffect(() => setPicked(readScope()), []);

  // Pilihan tersimpan yang outletnya sudah tidak ada diabaikan.
  const scope =
    activeOutlets.length === 1
      ? activeOutlets[0].id
      : picked && activeOutlets.some((o) => o.id === picked)
        ? picked
        : ALL;
  const waiting = !ready || outlets.length === 0;

  function pickScope(value: string) {
    setPicked(value);
    try {
      localStorage.setItem(SCOPE_KEY, value);
    } catch {
      // diabaikan
    }
  }

  const load = useCallback(async () => {
    const request = ++latest.current;
    setRefreshing(true);
    const outletQuery = scope === ALL ? "" : `outlet_id=${scope}`;
    const message = (err: unknown, fallback: string) => (err instanceof ApiError ? err.message : fallback);
    await Promise.all([
      apiClient
        .get<DashboardOverview>(`/dashboard?period=${period}${outletQuery && `&${outletQuery}`}`)
        .then((result) => {
          if (request !== latest.current) return;
          setData(result);
          setError(null);
        })
        .catch((err) => request === latest.current && setError(message(err, "Gagal memuat dashboard."))),
      apiClient
        .get<DashboardAttention>(`/dashboard/attention${outletQuery && `?${outletQuery}`}`)
        .then((result) => {
          if (request !== latest.current) return;
          setAttention(result);
          setAttentionError(null);
        })
        .catch((err) => request === latest.current && setAttentionError(message(err, "Gagal memuat keadaan outlet."))),
    ]);
    if (request === latest.current) setRefreshing(false);
  }, [period, scope]);

  // Ganti periode/outlet: angka lama tidak boleh tampil di bawah judul yang baru.
  useEffect(() => {
    if (waiting) return;
    setData(null);
    setAttention(null);
    void load();
  }, [waiting, load]);

  // Segarkan berkala selagi halaman dilihat, dan saat kembali ke tab ini.
  useEffect(() => {
    if (waiting) return;
    const refresh = () => document.visibilityState === "visible" && void load();
    const timer = setInterval(refresh, REFRESH_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [waiting, load]);

  if (!ready) return null;

  const role = getUser()?.role;
  const canOwn = role === "owner" || role === "admin";
  const scopeName = scope === ALL ? "Semua outlet" : (outlets.find((o) => o.id === scope)?.name ?? "");
  const updated = data
    ? new Date(data.generated_at).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })
    : null;

  return (
    <Page width="full">
      <PageHeader
        title="Dashboard"
        description={`${scopeName}${updated ? ` · diperbarui ${updated}` : ""}`}
        action={
          <>
            <Button variant="outline" disabled={refreshing} onClick={() => void load()}>
              <RefreshCw className={refreshing ? "h-4 w-4 animate-spin" : "h-4 w-4"} /> Muat ulang
            </Button>
            {canOwn && (
              <Button variant="outline" onClick={() => setEditingTargets(true)}>
                <Target className="h-4 w-4" /> Target
              </Button>
            )}
            {data?.has_data && (
              <a
                href={whatsAppLink(summaryMessage(data, getDeviceBusiness()?.name ?? null, scopeName))}
                target="_blank"
                rel="noopener noreferrer"
                className={buttonVariants()}
              >
                <MessageCircle className="h-4 w-4" /> Kirim ringkasan
              </a>
            )}
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-3">
        <FilterChips label="Periode" value={period} onChange={setPeriod} options={PERIODS} />
        {activeOutlets.length > 1 && (
          <Select aria-label="Cakupan outlet" value={scope} onChange={(e) => pickScope(e.target.value)} className="w-full sm:ml-auto sm:w-60">
            <option value={ALL}>Semua outlet</option>
            {activeOutlets.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </Select>
        )}
      </div>

      {error && <ErrorBanner message={error} onRetry={() => void load()} />}

      {!data ? (
        !error && (
          <SkeletonRegion label="Memuat dashboard" className="flex flex-col gap-6">
            <SkeletonStatCards count={6} className="md:grid-cols-3 2xl:grid-cols-6" />
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_24rem]">
              <Skeleton className="h-80 rounded-2xl" />
              <SkeletonCard rows={5} />
            </div>
          </SkeletonRegion>
        )
      ) : (
        <>
          {!data.has_data ? (
            <>
              <div className="rounded-2xl border border-border bg-card p-5">
                <h2 className="text-base font-semibold">Belum ada penjualan</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Angka penjualan dan grafik muncul setelah transaksi pertama disimpan.
                </p>
                <Link href="/transactions" className={`${buttonVariants()} mt-3`}>
                  <Plus className="h-4 w-4" /> Buka Kasir
                </Link>
              </div>
              {canOwn && <SetupChecklist />}
            </>
          ) : (
            <>
              <Metrics data={data} />
              <TargetCards targets={data.targets} />
            </>
          )}

          <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_24rem]">
            {/* Di layar sempit yang perlu ditindaklanjuti tampil sebelum grafik. */}
            <aside className="flex min-w-0 flex-col gap-4 xl:order-last">
              {attentionError && <ErrorBanner message={attentionError} onRetry={() => void load()} />}
              {attention ? (
                <>
                  <AttentionPanel items={attention.items} />
                  <DrawersPanel drawers={attention.drawers} />
                </>
              ) : (
                !attentionError && <SkeletonCard rows={5} />
              )}
              {canOwn && <ActivityPanel refreshKey={data.generated_at} />}
            </aside>

            {data.has_data && (
              <div className="flex min-w-0 flex-col gap-4">
                <Charts data={data} />
                {data.outlets && <OutletsPanel outlets={data.outlets} onPick={pickScope} />}
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  <Panel title="Produk terlaris" action={<PanelLink href="/reports?tab=produk">Semua produk</PanelLink>}>
                    <TopItemsList items={data.top_items} />
                  </Panel>
                  <Panel title="Cara bayar" action={<PanelLink href="/reports?tab=penjualan">Rincian</PanelLink>}>
                    <PaymentMethodList methods={data.payment_methods} />
                  </Panel>
                </div>
                <StaffPanel staff={data.staff} />
              </div>
            )}
          </div>
        </>
      )}

      {editingTargets && <TargetModal onSaved={() => void load()} onClose={() => setEditingTargets(false)} />}
    </Page>
  );
}

function Metrics({ data }: { data: DashboardOverview }) {
  const { metrics: m, comparisons } = data;
  const [first, second] = comparisons;
  // Pembanding yang kosong tidak dibandingkan: "naik dari nol" menyesatkan.
  const base = first && (first.transaction_count > 0 || Number(first.expenses ?? 0) > 0) ? first : null;
  const delta = (current: string | number, previous: string | number | null | undefined, money = true, higher = true) =>
    base && previous !== null && previous !== undefined ? (
      <DeltaBadge delta={compare(current, previous, { money, higherIsBetter: higher })} />
    ) : undefined;
  const lastWeek = (value: string | number, money = true) =>
    second ? `Minggu lalu ${money ? formatCurrency(value) : value}` : undefined;
  const net = Number(m.net_profit);

  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 2xl:grid-cols-6">
        <StatCard label="Penjualan" value={formatCurrency(m.sales)} badge={delta(m.sales, base?.sales)} hint={second ? lastWeek(second.sales) : "Setelah diskon & refund"} />
        <StatCard
          label="Transaksi"
          value={m.transaction_count.toLocaleString("id-ID")}
          badge={delta(m.transaction_count, base?.transaction_count, false)}
          hint={second ? lastWeek(second.transaction_count, false) : "Penjualan tersimpan"}
        />
        <StatCard
          label="Rata-rata belanja"
          value={formatCurrency(m.average)}
          badge={delta(m.average, base?.average)}
          hint={second ? lastWeek(second.average) : "Per transaksi"}
        />
        <StatCard
          label="Laba kotor"
          value={formatCurrency(m.gross_profit)}
          badge={delta(m.gross_profit, base?.gross_profit)}
          hint={Number(m.sales) > 0 ? `Margin ${formatPercent(share(m.gross_profit, m.sales))}` : "Penjualan dikurangi pajak & HPP"}
        />
        <StatCard
          label="Pengeluaran"
          value={formatCurrency(m.expenses ?? 0)}
          badge={delta(m.expenses ?? 0, base?.expenses, true, false)}
          hint="Dicatat di Pengeluaran"
        />
        <StatCard
          label="Laba bersih"
          value={formatCurrency(m.net_profit ?? 0)}
          badge={delta(m.net_profit ?? 0, base?.net_profit)}
          hint="Laba kotor − pengeluaran"
          accent={net > 0 ? "positive" : net < 0 ? "negative" : undefined}
        />
      </div>
      <p className="text-xs text-muted-foreground">
        {base
          ? data.period === "today"
            ? `Panah membandingkan dengan ${COMPARISON_LABELS[base.key]} sampai jam yang sama.`
            : `Panah membandingkan dengan ${COMPARISON_LABELS[base.key]} sampai titik waktu yang sama.`
          : first
            ? `Belum ada penjualan ${COMPARISON_LABELS[first.key]}${data.period === "today" ? " sampai jam ini" : ""} untuk dibandingkan.`
            : ""}
      </p>
    </div>
  );
}

const dayDate = (iso: string) => new Date(`${iso}T00:00:00`);
const pad = (n: number) => String(n).padStart(2, "0");

function Charts({ data }: { data: DashboardOverview }) {
  let hourly: SalesBar[] = [];
  if (data.hourly) {
    // Jam yang sama sekali tidak pernah ada penjualan dipangkas; minimal 08.00–20.00.
    const busy = data.hourly.filter((h) => h.count > 0 || Number(h.compare_sales) !== 0 || Number(h.sales) !== 0).map((h) => h.hour);
    const from = Math.min(8, ...busy);
    const to = Math.max(20, ...busy);
    hourly = data.hourly.slice(from, to + 1).map((h) => ({
      key: String(h.hour),
      tick: pad(h.hour),
      title: `Pukul ${pad(h.hour)}.00–${pad(h.hour)}.59`,
      value: Number(h.sales),
      count: h.count,
      compare: Number(h.compare_sales),
    }));
  }
  const trend: SalesBar[] = data.trend.map((d) => ({
    key: d.date,
    tick: dayDate(d.date).toLocaleDateString("id-ID", { day: "numeric", month: "short" }),
    title: dayDate(d.date).toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "short" }),
    value: Number(d.sales),
    count: d.count,
  }));
  const best = [...trend].sort((a, b) => b.value - a.value)[0];
  const trendTitle =
    data.period === "today" ? "14 hari terakhir" : data.period === "week" ? "7 hari terakhir" : "Per hari, bulan ini";

  return (
    <>
      {data.hourly && (
        <Panel title="Penjualan per jam" hint="Hari ini dibandingkan hari yang sama minggu lalu">
          <SalesChart
            label="Penjualan per jam"
            bars={hourly}
            seriesLabel="Hari ini"
            compareLabel="Minggu lalu"
            idle="Sentuh atau arahkan ke batang untuk melihat angkanya."
          />
        </Panel>
      )}
      <Panel title="Tren penjualan" hint={trendTitle} action={<PanelLink href="/reports">Buka Laporan</PanelLink>}>
        <SalesChart
          label={`Tren penjualan ${trendTitle.toLowerCase()}`}
          bars={trend}
          seriesLabel="Penjualan"
          idle={
            best && best.value > 0 ? (
              <>
                Tertinggi <span className="font-semibold text-foreground">{formatCurrency(best.value)}</span> · {best.title}
              </>
            ) : (
              "Belum ada penjualan pada rentang ini."
            )
          }
        />
      </Panel>
    </>
  );
}
