"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Category } from "@/lib/types";

// Tab kategori horizontal di kartu katalog (di atas grid produk) — di semua
// ukuran layar, supaya lebar layar sepenuhnya untuk produk. Tanpa scrollbar
// terlihat: saat chip meluap, tepi memudar + tombol ‹ › untuk menggeser
// (layar sentuh tetap bisa diusap). Chip aktif selalu digeser ke dalam layar.
export function CategoryChips({
  categories,
  activeCategoryId,
  onSelect,
  counts,
  totalCount,
  className,
}: {
  categories: Category[];
  activeCategoryId: string | null;
  onSelect: (categoryId: string | null) => void;
  /** Jumlah produk per category_id (opsional) — ditampilkan di chip. */
  counts?: Map<string, number>;
  /** Jumlah semua produk untuk chip "Semua". */
  totalCount?: number;
  className?: string;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false });

  const measure = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    setEdges({
      left: el.scrollLeft > 4,
      right: el.scrollLeft + el.clientWidth < el.scrollWidth - 4,
    });
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [measure, categories.length]);

  useEffect(() => {
    scrollRef.current
      ?.querySelector<HTMLElement>("[aria-pressed=true]")
      ?.scrollIntoView({
        block: "nearest",
        inline: "nearest",
        behavior: "smooth",
      });
  }, [activeCategoryId]);

  if (categories.length === 0) return null;

  function scrollBy(direction: 1 | -1) {
    const el = scrollRef.current;
    if (el)
      el.scrollBy({
        left: direction * el.clientWidth * 0.7,
        behavior: "smooth",
      });
  }

  return (
    <div className={cn("relative min-w-0", className)}>
      <div
        ref={scrollRef}
        onScroll={measure}
        role="group"
        aria-label="Kategori"
        className="scrollbar-none flex scroll-px-12 gap-2 overflow-x-auto overscroll-x-contain scroll-smooth"
      >
        <ChipButton
          label="Semua"
          count={totalCount}
          active={activeCategoryId === null}
          onClick={() => onSelect(null)}
        />
        {categories.map((c) => (
          <ChipButton
            key={c.id}
            label={c.name}
            count={counts?.get(c.id) ?? (counts ? 0 : undefined)}
            active={activeCategoryId === c.id}
            onClick={() => onSelect(c.id)}
          />
        ))}
      </div>

      {/* Tepi memudar + tombol geser saat chip meluap */}
      {edges.left && (
        <div className="pointer-events-none absolute inset-y-0 left-0 flex w-14 items-center bg-gradient-to-r from-card via-card/90 to-transparent">
          <EdgeButton direction="left" onClick={() => scrollBy(-1)} />
        </div>
      )}
      {edges.right && (
        <div className="pointer-events-none absolute inset-y-0 right-0 flex w-14 items-center justify-end bg-gradient-to-l from-card via-card/90 to-transparent">
          <EdgeButton direction="right" onClick={() => scrollBy(1)} />
        </div>
      )}
    </div>
  );
}

function EdgeButton({
  direction,
  onClick,
}: {
  direction: "left" | "right";
  onClick: () => void;
}) {
  const Icon = direction === "left" ? ChevronLeft : ChevronRight;
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-hidden
      onClick={onClick}
      className="pointer-events-auto flex h-8 w-8 items-center justify-center rounded-full border border-border bg-card text-muted-foreground shadow-sm transition-colors hover:text-foreground"
    >
      <Icon className="h-4 w-4" />
    </button>
  );
}

function ChipButton({
  label,
  count,
  active,
  onClick,
}: {
  label: string;
  count?: number;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border pl-4 text-sm font-medium transition-colors",
        count === undefined ? "pr-4" : "pr-1.5",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1",
        active
          ? "border-primary bg-primary text-primary-foreground shadow-sm"
          : "border-border bg-card text-foreground hover:border-primary/40 hover:bg-muted/60",
      )}
    >
      {label}
      {count !== undefined && (
        <span
          className={cn(
            "flex h-7 min-w-[1.75rem] items-center justify-center rounded-full px-1.5 text-xs font-semibold tabular-nums",
            active
              ? "bg-primary-foreground/20 text-primary-foreground"
              : count === 0
                ? "bg-muted text-muted-foreground/60"
                : "bg-muted text-muted-foreground",
          )}
        >
          {count}
        </span>
      )}
    </button>
  );
}
