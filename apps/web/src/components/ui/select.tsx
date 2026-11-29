"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { Tooltip } from "@/components/ui/tooltip";

// Dropdown kustom pengganti <select> bawaan (yang daftar opsinya tidak bisa
// di-styling & berbeda di tiap OS). API-nya sengaja sama dengan <select>:
// `value`, `onChange(e => e.target.value)`, anak <option>, `id`, `disabled` —
// jadi semua pemakai lama tetap jalan tanpa diubah.
//
// - Tombol pemicu bisa difokus (Label htmlFor → id), opsi dipilih lewat
//   aria-activedescendant sehingga fokus tetap di tombol (aman di dalam Modal).
// - Daftar dirender lewat portal (tidak terpotong overflow modal/kartu),
//   membalik ke atas bila ruang bawah kurang.
// - Lebih dari 8 opsi → kolom cari di atas daftar.
// - Opsi bernilai "" diperlakukan sebagai placeholder (teks abu-abu).

interface ParsedOption {
  value: string;
  label: string;
  disabled: boolean;
}

type SelectProps = Omit<
  React.SelectHTMLAttributes<HTMLSelectElement>,
  "value" | "onChange"
> & {
  value?: string | number | readonly string[];
  onChange?: (event: React.ChangeEvent<HTMLSelectElement>) => void;
};

const SEARCH_THRESHOLD = 8;
const MENU_MAX_HEIGHT = 288;

function textOf(node: React.ReactNode): string {
  if (node === null || node === undefined || typeof node === "boolean")
    return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (React.isValidElement<{ children?: React.ReactNode }>(node))
    return textOf(node.props.children);
  return "";
}

function parseOptions(children: React.ReactNode): ParsedOption[] {
  const out: ParsedOption[] = [];
  React.Children.forEach(children, (child) => {
    if (
      !React.isValidElement<{
        value?: unknown;
        disabled?: boolean;
        children?: React.ReactNode;
      }>(child)
    )
      return;
    if (child.type === React.Fragment) {
      out.push(...parseOptions(child.props.children));
      return;
    }
    if (child.type !== "option") return;
    const label = textOf(child.props.children);
    out.push({
      value:
        child.props.value === undefined ? label : String(child.props.value),
      label,
      disabled: !!child.props.disabled,
    });
  });
  return out;
}

export const Select = React.forwardRef<HTMLButtonElement, SelectProps>(
  (
    {
      className,
      children,
      value,
      onChange,
      id,
      disabled,
      "aria-label": ariaLabel,
      title,
    },
    ref,
  ) => {
    const options = React.useMemo(() => parseOptions(children), [children]);
    const current =
      value === undefined ? (options[0]?.value ?? "") : String(value);
    const selected = options.find((o) => o.value === current) ?? null;

    const autoId = React.useId();
    const listId = `${autoId}-list`;
    const triggerRef = React.useRef<HTMLButtonElement>(null);
    const menuRef = React.useRef<HTMLDivElement>(null);
    const searchRef = React.useRef<HTMLInputElement>(null);
    React.useImperativeHandle(
      ref,
      () => triggerRef.current as HTMLButtonElement,
    );

    const [open, setOpen] = React.useState(false);
    const [query, setQuery] = React.useState("");
    const [active, setActive] = React.useState(-1);
    const [pos, setPos] = React.useState<{
      left: number;
      width: number;
      top?: number;
      bottom?: number;
      maxHeight: number;
    } | null>(null);
    const typeahead = React.useRef({ text: "", at: 0 });

    const searchable = options.length > SEARCH_THRESHOLD;
    const visible = React.useMemo(() => {
      const q = query.trim().toLowerCase();
      return q
        ? options.filter((o) => o.label.toLowerCase().includes(q))
        : options;
    }, [options, query]);

    function emit(next: string) {
      if (next === current) return;
      // Bentuk event minimal yang dipakai pemanggil: e.target.value.
      const target = {
        value: next,
        id,
        name: undefined,
      } as unknown as HTMLSelectElement;
      onChange?.({
        target,
        currentTarget: target,
      } as React.ChangeEvent<HTMLSelectElement>);
    }

    function openMenu() {
      if (disabled) return;
      setQuery("");
      setActive(
        Math.max(
          0,
          options.findIndex((o) => o.value === current),
        ),
      );
      setOpen(true);
    }

    const close = React.useCallback((refocus = true) => {
      setOpen(false);
      setQuery("");
      if (refocus) triggerRef.current?.focus();
    }, []);

    function choose(option: ParsedOption | undefined) {
      if (!option || option.disabled) return;
      emit(option.value);
      close();
    }

    function move(delta: number) {
      if (visible.length === 0) return;
      setActive((i) => {
        let next = i;
        for (let step = 0; step < visible.length; step++) {
          next = (next + delta + visible.length) % visible.length;
          if (!visible[next].disabled) return next;
        }
        return i;
      });
    }

    // Posisi daftar: menempel di bawah tombol, atau di atas bila ruang bawah kurang.
    const place = React.useCallback(() => {
      const el = triggerRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const below = window.innerHeight - r.bottom - 8;
      const above = r.top - 8;
      const width = Math.max(r.width, 176);
      const left = Math.min(r.left, window.innerWidth - width - 8);
      if (below < Math.min(MENU_MAX_HEIGHT, 220) && above > below) {
        setPos({
          left,
          width,
          bottom: window.innerHeight - r.top + 4,
          maxHeight: Math.min(MENU_MAX_HEIGHT, above),
        });
      } else {
        setPos({
          left,
          width,
          top: r.bottom + 4,
          maxHeight: Math.min(MENU_MAX_HEIGHT, below),
        });
      }
    }, []);

    React.useLayoutEffect(() => {
      if (!open) return;
      place();
      if (searchable) searchRef.current?.focus();
      window.addEventListener("resize", place);
      window.addEventListener("scroll", place, true);
      return () => {
        window.removeEventListener("resize", place);
        window.removeEventListener("scroll", place, true);
      };
    }, [open, place, searchable]);

    // Klik di luar tombol & daftar menutup.
    React.useEffect(() => {
      if (!open) return;
      function onDown(e: MouseEvent) {
        const t = e.target as Node;
        if (triggerRef.current?.contains(t) || menuRef.current?.contains(t))
          return;
        close(false);
      }
      document.addEventListener("mousedown", onDown);
      return () => document.removeEventListener("mousedown", onDown);
    }, [open, close]);

    // Opsi aktif selalu terlihat saat digulir dengan keyboard.
    React.useEffect(() => {
      if (!open || active < 0) return;
      document
        .getElementById(`${autoId}-opt-${active}`)
        ?.scrollIntoView({ block: "nearest" });
    }, [open, active, autoId]);

    // Hasil cari berubah → opsi aktif kembali ke yang pertama.
    React.useEffect(() => {
      if (open) setActive(visible.findIndex((o) => !o.disabled));
    }, [query]); // eslint-disable-line react-hooks/exhaustive-deps

    function handleKeyDown(e: React.KeyboardEvent) {
      if (!open) {
        if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
          e.preventDefault();
          openMenu();
        }
        return;
      }
      switch (e.key) {
        case "ArrowDown":
          e.preventDefault();
          move(1);
          return;
        case "ArrowUp":
          e.preventDefault();
          move(-1);
          return;
        case "Home":
          e.preventDefault();
          setActive(visible.findIndex((o) => !o.disabled));
          return;
        case "End":
          e.preventDefault();
          setActive(
            visible.length -
              1 -
              [...visible].reverse().findIndex((o) => !o.disabled),
          );
          return;
        case "Enter":
          e.preventDefault();
          choose(visible[active]);
          return;
        case "Escape":
          // Jangan ikut menutup Modal di belakangnya.
          e.preventDefault();
          e.stopPropagation();
          close();
          return;
        case "Tab":
          e.preventDefault();
          e.stopPropagation();
          close();
          return;
        default:
          // Ketik huruf (tanpa kolom cari) → lompat ke opsi berawalan itu.
          if (
            !searchable &&
            e.key.length === 1 &&
            !e.ctrlKey &&
            !e.metaKey &&
            !e.altKey
          ) {
            const now = Date.now();
            const ta = typeahead.current;
            ta.text =
              now - ta.at > 600
                ? e.key.toLowerCase()
                : ta.text + e.key.toLowerCase();
            ta.at = now;
            const hit = visible.findIndex(
              (o) => !o.disabled && o.label.toLowerCase().startsWith(ta.text),
            );
            if (hit >= 0) setActive(hit);
          }
      }
    }

    const placeholder = current === "";

    const trigger = (
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={
          open && active >= 0 ? `${autoId}-opt-${active}` : undefined
        }
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => (open ? close() : openMenu())}
        onKeyDown={handleKeyDown}
        className={cn(
          "flex h-10 w-full items-center justify-between gap-2 rounded-lg border border-input bg-card px-3 text-left text-sm transition-colors",
          "hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          "disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-input",
          open && "border-primary ring-2 ring-primary/20",
          className,
        )}
      >
        <span
          className={cn(
            "min-w-0 flex-1 truncate",
            placeholder && "text-muted-foreground",
          )}
        >
          {selected?.label ?? ""}
        </span>
        <ChevronDown
          className={cn(
            "h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200",
            open && "rotate-180",
          )}
        />
      </button>
    );

    return (
      <>
        {title ? (
          <Tooltip content={title} className="flex w-full">
            {trigger}
          </Tooltip>
        ) : (
          trigger
        )}

        {open &&
          pos &&
          createPortal(
            <div
              ref={menuRef}
              style={{
                left: pos.left,
                width: pos.width,
                top: pos.top,
                bottom: pos.bottom,
                maxHeight: pos.maxHeight,
              }}
              className="dropdown-pop fixed z-[70] flex flex-col overflow-hidden rounded-xl border border-border bg-card shadow-lg"
            >
              {searchable && (
                <div className="relative shrink-0 border-b border-border p-1.5">
                  <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <input
                    ref={searchRef}
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    onKeyDown={handleKeyDown}
                    placeholder="Cari…"
                    aria-label="Cari opsi"
                    aria-controls={listId}
                    aria-activedescendant={
                      active >= 0 ? `${autoId}-opt-${active}` : undefined
                    }
                    className="h-9 w-full rounded-lg bg-muted/60 pl-8 pr-2 text-sm outline-none placeholder:text-muted-foreground focus:bg-muted"
                  />
                </div>
              )}
              <div
                id={listId}
                role="listbox"
                aria-labelledby={id}
                className="scrollbar-slim min-h-0 flex-1 overflow-y-auto overscroll-contain p-1"
              >
                {visible.length === 0 ? (
                  <p className="px-2.5 py-6 text-center text-sm text-muted-foreground">
                    Tidak ada yang cocok.
                  </p>
                ) : (
                  visible.map((o, i) => {
                    const isSelected = o.value === current;
                    return (
                      <div
                        key={`${o.value}-${i}`}
                        id={`${autoId}-opt-${i}`}
                        role="option"
                        aria-selected={isSelected}
                        aria-disabled={o.disabled || undefined}
                        onMouseEnter={() => !o.disabled && setActive(i)}
                        // mousedown (bukan click) supaya fokus tidak sempat pindah dari tombol.
                        onMouseDown={(e) => {
                          e.preventDefault();
                          choose(o);
                        }}
                        className={cn(
                          "flex min-h-9 cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-sm",
                          i === active && !o.disabled && "bg-muted",
                          isSelected && "font-medium text-primary",
                          o.value === "" &&
                            !isSelected &&
                            "text-muted-foreground",
                          o.disabled && "cursor-not-allowed opacity-40",
                        )}
                      >
                        <span className="min-w-0 flex-1 truncate">
                          {o.label}
                        </span>
                        {isSelected && <Check className="h-4 w-4 shrink-0" />}
                      </div>
                    );
                  })
                )}
              </div>
            </div>,
            document.body,
          )}
      </>
    );
  },
);
Select.displayName = "Select";
