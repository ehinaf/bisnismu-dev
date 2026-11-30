"use client";

import { useState } from "react";
import { SearchX } from "lucide-react";
import { PromoCard, type PromoCardData } from "@/components/promotions/promo-card";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { FilterChips } from "@/components/ui/filter-chips";
import { RowMenu, type RowMenuItem } from "@/components/ui/row-menu";
import { SearchInput } from "@/components/ui/search-input";
import { Skeleton, SkeletonRegion } from "@/components/ui/skeleton";
import { OFF_STATUSES, type PromoStatus } from "@/lib/promotions";

export interface PromoRow extends PromoCardData {
  id: string;
  onOpen: () => void;
  actions: RowMenuItem[];
  footer?: React.ReactNode;
}

export type PromoFilter = "all" | "active" | "idle" | "scheduled" | "off";

// Yang sedang jalan tampil dulu; urutan dari server dipertahankan di dalam tiap status.
const ORDER: PromoStatus[] = ["active", "idle", "scheduled", "exhausted", "ended", "inactive"];
const GRID = "grid grid-cols-[repeat(auto-fill,minmax(min(100%,19rem),1fr))] gap-3";

function matches(row: PromoRow, filter: PromoFilter) {
  if (filter === "all") return true;
  if (filter === "off") return OFF_STATUSES.includes(row.status);
  return row.status === filter;
}

// Dipakai tab promo dan voucher: cari, filter status, dan kartu yang sama.
export function PromoList({
  rows,
  noun,
  filters,
}: {
  rows: PromoRow[];
  noun: string;
  filters: ReadonlyArray<{ value: PromoFilter; label: string }>;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<PromoFilter>("all");
  const q = query.trim().toLowerCase();
  const visible = rows
    .filter(
      (r) =>
        matches(r, filter) &&
        (!q || [r.title, r.value, ...r.facts.map((f) => f.text)].some((v) => v.toLowerCase().includes(q))),
    )
    .sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status));

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-3 2xl:flex-row 2xl:items-center">
        <SearchInput
          value={query}
          onChange={setQuery}
          label={`Cari ${noun}`}
          placeholder={`Cari ${noun}…`}
          className="w-full 2xl:w-[26rem]"
        />
        <FilterChips
          label="Filter status"
          value={filter}
          onChange={setFilter}
          options={filters.map((f) => ({ ...f, count: rows.filter((r) => matches(r, f.value)).length }))}
          className="min-w-0"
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
            <li key={row.id}>
              <PromoCard
                data={row}
                onOpen={row.onOpen}
                menu={<RowMenu label={`Aksi ${row.title}`} items={row.actions} />}
                footer={row.footer}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function PromoListSkeleton({ label }: { label: string }) {
  return (
    <SkeletonRegion label={label} className="flex flex-col gap-3">
      <Skeleton className="h-10 rounded-xl 2xl:w-[26rem]" />
      <div className={GRID}>
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4">
            <Skeleton className="h-5 w-24 rounded-full" />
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
