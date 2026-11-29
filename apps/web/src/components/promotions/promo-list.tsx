"use client";

import { useState } from "react";
import { SearchX } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { FilterChips } from "@/components/ui/filter-chips";
import { RowMenu, type RowMenuItem } from "@/components/ui/row-menu";
import { SearchInput } from "@/components/ui/search-input";
import { Skeleton, SkeletonRegion } from "@/components/ui/skeleton";
import { PROMO_STATUS_BADGE, type PromoStatus } from "@/lib/promotions";
import { cn } from "@/lib/utils";

export interface PromoRow {
  id: string;
  title: string;
  value: string;
  /** Syarat berlaku, satu baris per butir. */
  details: string[];
  status: PromoStatus;
  /** Pemakaian voucher; `limit` null = tanpa batas. */
  usage?: { used: number; limit: number | null };
  onOpen: () => void;
  actions: RowMenuItem[];
}

type Filter = "all" | "active" | "scheduled" | "off";

const OFF: PromoStatus[] = ["ended", "exhausted", "inactive"];
const GRID = "grid grid-cols-[repeat(auto-fill,minmax(min(100%,21rem),1fr))] gap-3";

function matches(row: PromoRow, filter: Filter) {
  if (filter === "all") return true;
  if (filter === "off") return OFF.includes(row.status);
  return row.status === filter;
}

// Dipakai tab promo dan voucher: cari, filter status, dan kartu yang sama.
export function PromoList({ rows, noun }: { rows: PromoRow[]; noun: string }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const q = query.trim().toLowerCase();
  const visible = rows.filter(
    (r) => matches(r, filter) && (!q || [r.title, r.value, ...r.details].some((v) => v.toLowerCase().includes(q))),
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <SearchInput
          value={query}
          onChange={setQuery}
          label={`Cari ${noun}`}
          placeholder={`Cari ${noun}…`}
          className="w-full xl:w-[26rem]"
        />
        <FilterChips
          label="Filter status"
          value={filter}
          onChange={setFilter}
          options={(
            [
              ["all", "Semua"],
              ["active", "Aktif"],
              ["scheduled", "Terjadwal"],
              ["off", "Tidak berlaku"],
            ] as const
          ).map(([value, label]) => ({ value, label, count: rows.filter((r) => matches(r, value)).length }))}
        />
      </div>

      {visible.length === 0 ? (
        <EmptyState
          icon={SearchX}
          title={`Tidak ada ${noun} yang cocok`}
          description="Ubah kata kunci atau filter."
          action={
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setQuery("");
                setFilter("all");
              }}
            >
              Reset filter
            </Button>
          }
        />
      ) : (
        <ul className={GRID}>
          {visible.map((row) => (
            <li
              key={row.id}
              className="flex flex-col rounded-2xl border border-border bg-card transition-colors hover:border-primary/40"
            >
              <div className="flex items-start gap-2 p-4 pb-0">
                <button
                  type="button"
                  onClick={row.onOpen}
                  className="min-w-0 flex-1 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="line-clamp-2 text-sm font-semibold">{row.title}</span>
                  <span
                    className={cn(
                      "mt-1 block truncate text-2xl font-semibold tracking-tight tabular-nums",
                      OFF.includes(row.status) ? "text-muted-foreground" : "text-primary",
                    )}
                  >
                    {row.value}
                  </span>
                </button>
                <Badge variant={PROMO_STATUS_BADGE[row.status].variant} className="mt-1.5 shrink-0">
                  <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current" />
                  {PROMO_STATUS_BADGE[row.status].label}
                </Badge>
                <RowMenu label={`Aksi ${row.title}`} items={row.actions} />
              </div>
              <ul className="flex flex-1 flex-col gap-0.5 p-4 pt-2 text-xs text-muted-foreground">
                {row.details.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
              {row.usage && <Usage {...row.usage} />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Usage({ used, limit }: { used: number; limit: number | null }) {
  return (
    <div className="flex flex-col gap-1.5 border-t border-border px-4 py-3 text-xs">
      <div className="flex justify-between gap-3">
        <span className="text-muted-foreground">Terpakai</span>
        <span className="font-medium tabular-nums">
          {limit === null ? `${used}× · tanpa batas` : `${used} dari ${limit}`}
        </span>
      </div>
      {limit !== null && (
        <div aria-hidden className="h-1.5 overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full bg-primary"
            style={{ width: `${Math.min(100, (used / Math.max(limit, 1)) * 100)}%` }}
          />
        </div>
      )}
    </div>
  );
}

export function PromoListSkeleton({ label }: { label: string }) {
  return (
    <SkeletonRegion label={label} className="flex flex-col gap-3">
      <Skeleton className="h-10 rounded-xl xl:w-[26rem]" />
      <div className={GRID}>
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4">
            <Skeleton className="h-3.5 w-1/2" />
            <Skeleton className="h-7 w-1/3" />
            <Skeleton className="h-3 w-4/5" />
            <Skeleton className="h-3 w-2/5" />
          </div>
        ))}
      </div>
    </SkeletonRegion>
  );
}
