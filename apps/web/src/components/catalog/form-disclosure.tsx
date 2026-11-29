"use client";

import { useId } from "react";
import { ChevronDown, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Bagian lipat di form produk. Judul berupa pertanyaan sehari-hari
 * ("Punya ukuran/rasa?") supaya pengguna tahu kapan bagian ini perlu dibuka;
 * `summary` merangkum isi yang sudah ada saat tertutup ("3 varian").
 */
export function FormDisclosure({
  title,
  hint,
  summary,
  open,
  busy = false,
  onToggle,
  children,
}: {
  title: string;
  hint: string;
  summary?: string | null;
  open: boolean;
  /** Mis. produk sedang disimpan otomatis sebelum bagian dibuka. */
  busy?: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  const panelId = useId();
  return (
    <section className={cn("rounded-xl border bg-card transition-colors", open ? "border-border" : "border-border hover:border-primary/40")}>
      <h3>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          disabled={busy}
          onClick={onToggle}
          className="flex w-full items-center gap-3 rounded-xl px-4 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold">{title}</span>
            <span className="block text-xs text-muted-foreground">{hint}</span>
          </span>
          {summary && !open && (
            <span className="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">{summary}</span>
          )}
          {busy ? (
            <Loader2 aria-hidden className="h-4 w-4 shrink-0 animate-spin text-muted-foreground" />
          ) : (
            <ChevronDown aria-hidden className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200", open && "rotate-180")} />
          )}
        </button>
      </h3>
      {open && (
        <div id={panelId} className="border-t border-border px-4 pb-4 pt-3">
          {children}
        </div>
      )}
    </section>
  );
}
