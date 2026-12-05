"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { CheckCircle2, Loader2, ScanLine, SearchX } from "lucide-react";
import { OpnameReviewModal } from "@/components/stock-ops/opname-review-modal";
import { useOpnameCounts } from "@/components/stock-ops/use-opname-counts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DataTableSkeleton } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBanner } from "@/components/ui/error-banner";
import { FilterChips } from "@/components/ui/filter-chips";
import { Input } from "@/components/ui/input";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { apiClient, ApiError } from "@/lib/api-client";
import { useManagementGuard } from "@/lib/hooks/use-management-guard";
import { formatQuantity, quantityToInput } from "@/lib/stock";
import {
  OPNAME_STATUS,
  opnameCounted,
  opnameDifference,
  opnameDifferences,
  opnameLineName,
  shortDate,
  type OpnameLine,
} from "@/lib/stock-ops";
import { toast } from "@/lib/stores/toast-store";
import { cn } from "@/lib/utils";
import type { StockOpname } from "@/lib/types";

type Filter = "all" | "uncounted" | "counted" | "different";

const LIST_HREF = "/stock/transfers?tab=opnames";

function matches(line: OpnameLine, filter: Filter) {
  if (filter === "uncounted") return line.counted_at === null;
  if (filter === "counted") return line.counted_at !== null;
  if (filter === "different") return opnameDifference(line) !== 0;
  return true;
}

/** Barcode baris: varian memakai barcodenya sendiri, selain itu barcode item. */
const barcodeOf = (line: OpnameLine) => (line.variant ? line.variant.barcode : line.item.barcode);

export default function OpnamePage() {
  const ready = useManagementGuard();
  const { id } = useParams<{ id: string }>();
  const [opname, setOpname] = useState<StockOpname | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const result = await apiClient.get<StockOpname>(`/inventory/opnames/${id}`);
      setOpname(result);
      return result;
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal memuat stock opname.");
      return null;
    }
  }, [id]);

  useEffect(() => {
    if (ready) void load();
  }, [ready, load]);

  if (!ready) return null;

  if (!opname || opname.id !== id) {
    return (
      <Page width="full">
        <PageHeader title="Stock opname" backHref={LIST_HREF} backLabel="Stock opname" />
        {error ? (
          <ErrorBanner message={error} onRetry={() => void load()} />
        ) : (
          <DataTableSkeleton label="Memuat stock opname" />
        )}
      </Page>
    );
  }

  return <OpnameSheet key={opname.id} opname={opname} onChange={setOpname} reload={load} />;
}

function OpnameSheet({
  opname,
  onChange,
  reload,
}: {
  opname: StockOpname;
  onChange: React.Dispatch<React.SetStateAction<StockOpname | null>>;
  reload: () => Promise<StockOpname | null>;
}) {
  const router = useRouter();
  const draft = opname.status === "draft";
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  // Anggota daftar dibekukan saat filter dipilih, supaya baris yang baru dihitung
  // tidak menghilang dari bawah kursor.
  const [members, setMembers] = useState<ReadonlySet<string> | null>(null);
  const [lastScan, setLastScan] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const inputs = useRef(new Map<string, HTMLInputElement>());

  const lines = useMemo(
    () => [...opname.items].sort((a, b) => opnameLineName(a).localeCompare(opnameLineName(b), "id")),
    [opname.items],
  );

  const onLineSaved = useCallback(
    (saved: OpnameLine) =>
      onChange((current) =>
        current ? { ...current, items: current.items.map((l) => (l.id === saved.id ? saved : l)) } : current,
      ),
    [onChange],
  );
  const counts = useOpnameCounts(opname.id, opname.items, onLineSaved);
  const unsaved = Object.keys(counts.drafts).length;

  // Isian yang belum tersimpan hilang bila tab ditutup.
  useEffect(() => {
    if (unsaved === 0) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);

  const counted = opnameCounted(opname);
  const total = opname.items.length;
  const differences = opnameDifferences(opname).length;

  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const visible = lines.filter((line) => {
    if (members && !members.has(line.id)) return false;
    if (words.length === 0) return true;
    const haystack = [opnameLineName(line), line.item.sku, barcodeOf(line)].join(" ").toLowerCase();
    return words.every((w) => haystack.includes(w));
  });

  function chooseFilter(value: Filter) {
    setFilter(value);
    setMembers(value === "all" ? null : new Set(opname.items.filter((l) => matches(l, value)).map((l) => l.id)));
  }

  function submitQuery() {
    const code = query.trim().toLowerCase();
    if (!code) return;
    // SKU item dipakai bersama semua variannya: hanya kecocokan tunggal yang dianggap scan.
    const barcodeHits = lines.filter((l) => barcodeOf(l)?.toLowerCase() === code);
    const skuHits = lines.filter((l) => l.item.sku?.toLowerCase() === code);
    const hit = barcodeHits.length === 1 ? barcodeHits[0] : skuHits.length === 1 ? skuHits[0] : null;
    if (draft && hit) {
      const value = counts.addOne(hit.id);
      setLastScan(`${opnameLineName(hit)}: ${formatQuantity(value)}`);
      setQuery("");
    } else if (visible[0]) {
      inputs.current.get(visible[0].id)?.focus();
    }
  }

  async function openReview() {
    if (preparing) return;
    setNotice(null);
    setActionError(null);
    setPreparing(true);
    const left = await counts.flush();
    if (left.length > 0) {
      setPreparing(false);
      setNotice(`${left.length} hitungan belum tersimpan. Perbaiki atau kosongkan dulu.`);
      // Tampilkan semua supaya barisnya pasti ada di daftar.
      setQuery("");
      chooseFilter("all");
      requestAnimationFrame(() => inputs.current.get(left[0])?.focus());
      return;
    }
    const fresh = await reload();
    setPreparing(false);
    if (fresh) setReviewing(true);
    else setNotice("Gagal memuat data terbaru. Coba lagi.");
  }

  async function complete() {
    setBusy(true);
    setActionError(null);
    try {
      const result = await apiClient.post<StockOpname>(`/inventory/opnames/${opname.id}/complete`);
      toast.success("Opname selesai; penyesuaian stok dicatat.");
      setReviewing(false);
      setFilter("all");
      setMembers(null);
      setQuery("");
      onChange(result);
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : "Gagal menyelesaikan opname.");
    } finally {
      setBusy(false);
    }
  }

  async function cancel() {
    setBusy(true);
    try {
      await apiClient.post(`/inventory/opnames/${opname.id}/cancel`);
      toast.success("Opname dibatalkan.");
      router.push(LIST_HREF);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Gagal membatalkan opname.");
      setBusy(false);
      setConfirmCancel(false);
      void reload();
    }
  }

  const chips: Array<{ value: Filter; label: string }> = draft
    ? [
        { value: "all", label: "Semua" },
        { value: "uncounted", label: "Belum dihitung" },
        { value: "counted", label: "Sudah dihitung" },
        { value: "different", label: "Selisih" },
      ]
    : [
        { value: "all", label: "Semua" },
        { value: "different", label: "Selisih" },
      ];

  return (
    <Page width="full">
      <PageHeader
        title={opname.opname_number}
        description={`${opname.outlet.name} · dibuat ${shortDate(opname.created_at)}${
          opname.completed_at ? ` · selesai ${shortDate(opname.completed_at)}` : ""
        }`}
        backHref={LIST_HREF}
        backLabel="Stock opname"
        action={
          <Badge variant={OPNAME_STATUS[opname.status].variant}>
            <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current" />
            {OPNAME_STATUS[opname.status].label}
          </Badge>
        }
      />

      {/* Desktop: daftar di kiri, progres menempel di kanan. HP: progres di atas. */}
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <section
          aria-label="Progres hitungan"
          className="flex flex-col gap-2 rounded-2xl border border-border bg-card p-4 xl:sticky xl:top-4 xl:order-2"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-base font-semibold tabular-nums">
              {counted} dari {total} dihitung
            </p>
            <p className="text-sm text-muted-foreground">
              {differences ? `${differences} barang selisih` : draft ? "Belum ada selisih" : "Tanpa selisih"}
            </p>
          </div>
          <div
            role="progressbar"
            aria-label="Barang yang sudah dihitung"
            aria-valuemin={0}
            aria-valuemax={total}
            aria-valuenow={counted}
            className="h-2 overflow-hidden rounded-full bg-muted"
          >
            <div
              className="h-full rounded-full bg-primary transition-[width]"
              style={{ width: `${total ? (counted / total) * 100 : 0}%` }}
            />
          </div>
          {draft && (
            <p className="text-xs text-muted-foreground">
              Tiap hitungan tersimpan otomatis dan dibandingkan dengan stok saat disimpan, jadi penjualan sesudahnya
              tidak tertimpa. Stok baru berubah saat opname diselesaikan.
            </p>
          )}
        </section>

        <div className="flex min-w-0 flex-col gap-6 xl:order-1">
          <div className="flex flex-col gap-3">
            <div className="relative">
              <ScanLine
                aria-hidden
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              />
              <input
                type="search"
                aria-label={draft ? "Scan barcode atau cari barang" : "Cari barang"}
                placeholder={draft ? "Scan barcode (menambah 1), atau cari nama / SKU" : "Cari nama, SKU, atau barcode"}
                autoComplete="off"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    submitQuery();
                  } else if (e.key === "Escape") {
                    setQuery("");
                  }
                }}
                className="h-11 w-full rounded-xl border border-input bg-card pl-10 pr-3 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>
            {lastScan && (
              <p role="status" className="flex items-center gap-2 text-sm text-success">
                <CheckCircle2 aria-hidden className="h-4 w-4 shrink-0" />
                {lastScan}
              </p>
            )}
            <FilterChips
              label="Filter barang"
              value={filter}
              onChange={chooseFilter}
              options={chips.map((c) => ({ ...c, count: opname.items.filter((l) => matches(l, c.value)).length }))}
            />
          </div>

          {visible.length === 0 ? (
            <EmptyState
              icon={SearchX}
              title="Tidak ada barang yang cocok"
              description="Ubah kata kunci atau filter."
              action={
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setQuery("");
                    chooseFilter("all");
                  }}
                >
                  Reset filter
                </Button>
              }
            />
          ) : (
            <ul aria-label="Barang opname" className="divide-y divide-border rounded-2xl border border-border bg-card">
              {visible.map((line, index) => {
                const diff = opnameDifference(line);
                const isCounted = line.counted_at !== null;
                const unit = line.item.unit?.symbol ?? "";
                const typed = counts.drafts[line.id];
                const lineError = counts.errors[line.id];
                const isSaving = counts.saving.has(line.id);
                return (
                  <li key={line.id} className="flex flex-col gap-1 px-4 py-3 text-sm">
                    <div className="flex items-center gap-3">
                      <label htmlFor={draft ? `count-${line.id}` : undefined} className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{opnameLineName(line)}</span>
                        <span className="block truncate text-xs tabular-nums text-muted-foreground">
                          Sistem {formatQuantity(line.system_qty)} {unit}
                          {!draft && ` · fisik ${formatQuantity(line.counted_qty)} ${unit}`}
                          {line.item.sku && ` · ${line.item.sku}`}
                        </span>
                      </label>
                      <span
                        className={cn(
                          "w-20 shrink-0 text-right font-semibold tabular-nums",
                          diff < 0 ? "text-destructive" : diff > 0 ? "text-success" : "text-muted-foreground",
                        )}
                      >
                        {diff !== 0
                          ? `${diff > 0 ? "+" : "−"}${formatQuantity(Math.abs(diff))}`
                          : isCounted
                            ? "Cocok"
                            : "—"}
                      </span>
                      {draft && (
                        <>
                          <span className="flex w-5 shrink-0 justify-center">
                            {isSaving ? (
                              <Loader2 aria-label="Menyimpan" className="h-4 w-4 animate-spin text-muted-foreground" />
                            ) : (
                              isCounted &&
                              typed === undefined && (
                                <CheckCircle2 aria-label="Sudah dihitung" className="h-4 w-4 text-success" />
                              )
                            )}
                          </span>
                          <Input
                            id={`count-${line.id}`}
                            ref={(el) => {
                              if (el) inputs.current.set(line.id, el);
                              else inputs.current.delete(line.id);
                            }}
                            inputMode={line.item.unit?.allow_decimal ? "decimal" : "numeric"}
                            autoComplete="off"
                            placeholder="Hitung"
                            aria-invalid={!!lineError}
                            value={typed ?? (isCounted ? quantityToInput(line.counted_qty) : "")}
                            onChange={(e) => {
                              setNotice(null);
                              counts.type(line.id, e.target.value);
                            }}
                            onFocus={(e) => e.target.select()}
                            onBlur={() => counts.commit(line.id)}
                            onKeyDown={(e) => {
                              if (e.key !== "Enter") return;
                              e.preventDefault();
                              // Pindah fokus memicu simpan lewat onBlur; baris terakhir disimpan langsung.
                              const next = visible[index + 1];
                              if (next) inputs.current.get(next.id)?.focus();
                              else counts.commit(line.id);
                            }}
                            className={cn(
                              "w-24 shrink-0 text-right font-semibold tabular-nums",
                              lineError && "border-destructive",
                            )}
                          />
                        </>
                      )}
                    </div>
                    {lineError && (
                      <p role="alert" className="flex flex-wrap justify-end gap-x-2 text-xs font-medium text-destructive">
                        {lineError}
                        <button type="button" className="underline" onClick={() => counts.commit(line.id)}>
                          Coba lagi
                        </button>
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      {draft && (
        <footer className="sticky bottom-3 z-10 flex flex-col gap-2 rounded-2xl border border-border bg-card p-3 shadow-lg sm:px-4">
          {notice && (
            <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {notice}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm tabular-nums text-muted-foreground" aria-live="polite">
              {counts.saving.size > 0 ? "Menyimpan..." : `${counted}/${total} dihitung`}
            </p>
            <div className="flex w-full gap-2 sm:w-auto">
              <Button
                type="button"
                variant="outline"
                className="text-destructive"
                onClick={() => setConfirmCancel(true)}
              >
                Batalkan opname
              </Button>
              <Button
                type="button"
                className="flex-1 sm:flex-none"
                disabled={preparing}
                onClick={() => void openReview()}
              >
                {preparing ? "Menyiapkan..." : "Tinjau & selesaikan"}
              </Button>
            </div>
          </div>
        </footer>
      )}

      {reviewing && draft && (
        <OpnameReviewModal
          opname={opname}
          busy={busy}
          error={actionError}
          onComplete={() => void complete()}
          onClose={() => !busy && setReviewing(false)}
        />
      )}
      <ConfirmDialog
        open={confirmCancel}
        title="Batalkan opname?"
        description="Hasil hitung di opname ini tidak akan dipakai."
        confirmLabel="Batalkan opname"
        destructive
        busy={busy}
        onConfirm={() => void cancel()}
        onClose={() => setConfirmCancel(false)}
      />
    </Page>
  );
}
