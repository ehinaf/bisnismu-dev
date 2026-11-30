"use client";

import { useEffect, useId, useRef, useState } from "react";
import { MoreHorizontal } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface RowMenuItem {
  label: string;
  onSelect: () => void;
  destructive?: boolean;
}

// Menu "⋯" per baris tabel (pola Stripe): aksi sekunder disembunyikan supaya
// baris tidak penuh tombol. Keyboard: Enter/Spasi/↓ membuka, ↑↓ pindah,
// Escape/Tab menutup dan fokus kembali ke tombol.
export function RowMenu({
  label,
  items,
  trigger,
  disabled = false,
}: {
  label: string;
  items: RowMenuItem[];
  /** Isi tombol pengganti "⋯" — tombolnya jadi tombol biasa (mis. "Ekspor" di header halaman). */
  trigger?: React.ReactNode;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    menuRef.current?.querySelector<HTMLButtonElement>("[role=menuitem]")?.focus();
    function onPointer(e: MouseEvent) {
      if (!menuRef.current?.contains(e.target as Node) && !buttonRef.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onPointer);
    return () => document.removeEventListener("mousedown", onPointer);
  }, [open]);

  function close(focusButton = true) {
    setOpen(false);
    if (focusButton) buttonRef.current?.focus();
  }

  function onMenuKey(e: React.KeyboardEvent) {
    const entries = [...(menuRef.current?.querySelectorAll<HTMLButtonElement>("[role=menuitem]") ?? [])];
    const index = entries.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const next = (index + (e.key === "ArrowDown" ? 1 : -1) + entries.length) % entries.length;
      entries[next]?.focus();
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === "Tab") {
      close(false);
    }
  }

  return (
    <div className="relative" onClick={(e) => e.stopPropagation()}>
      <button
        ref={buttonRef}
        type="button"
        aria-label={trigger ? undefined : label}
        disabled={disabled}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && !open) {
            e.preventDefault();
            setOpen(true);
          }
        }}
        className={
          trigger
            ? buttonVariants({ variant: "outline" })
            : cn(
                "flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                open && "bg-muted text-foreground",
              )
        }
      >
        {trigger ?? <MoreHorizontal className="h-4 w-4" />}
      </button>
      {open && (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label={label}
          onKeyDown={onMenuKey}
          className={cn(
            "dropdown-pop absolute top-full z-50 mt-1 rounded-xl border border-border bg-card p-1 shadow-lg",
            // Tombol header ada di kiri pada ponsel, di kanan mulai sm.
            trigger ? "left-0 min-w-[15rem] sm:left-auto sm:right-0" : "right-0 min-w-[11rem]",
          )}
        >
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              onClick={() => {
                close(false);
                item.onSelect();
              }}
              className={cn(
                "flex min-h-9 w-full items-center rounded-lg px-2.5 py-2 text-left text-sm outline-none transition-colors",
                item.destructive
                  ? "text-destructive hover:bg-destructive/10 focus-visible:bg-destructive/10"
                  : "hover:bg-muted focus-visible:bg-muted",
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
