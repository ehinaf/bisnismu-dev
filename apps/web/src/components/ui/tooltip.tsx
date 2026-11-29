"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

type Side = "top" | "right" | "bottom" | "left";

const GAP = 8;
const SHOW_DELAY = 350;

/**
 * Tooltip aplikasi (pengganti atribut `title` bawaan browser):
 * - muncul setelah jeda singkat saat hover, langsung saat fokus keyboard;
 *   hilang saat kursor keluar, blur, Escape, atau halaman digulir;
 * - dirender lewat portal (tidak terpotong kartu/modal yang overflow-hidden),
 *   membalik ke sisi seberang bila tidak muat di layar;
 * - terhubung ke elemen lewat aria-describedby (dibaca pembaca layar).
 *
 * Anak dibungkus <span> (default inline-flex); atur `className` bila
 * pembungkus perlu ikut tata letak (mis. "flex min-w-0 flex-1").
 * `content` kosong/null → anak dirender tanpa tooltip.
 */
export function Tooltip({
  content,
  side = "top",
  shortcut,
  count,
  offset = GAP,
  className,
  children,
}: {
  content: React.ReactNode;
  side?: Side;
  /** Petunjuk tombol pintas, mis. "[" atau "F5". */
  shortcut?: string;
  /** Angka kecil di samping teks (mis. jumlah badge). */
  count?: number;
  /** Jarak dari elemen (px). Rail sidebar memakai jarak lebih besar supaya keluar dari kartunya. */
  offset?: number;
  className?: string;
  children: React.ReactNode;
}) {
  const id = React.useId();
  const wrapRef = React.useRef<HTMLSpanElement>(null);
  const tipRef = React.useRef<HTMLDivElement>(null);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const [open, setOpen] = React.useState(false);
  const [placement, setPlacement] = React.useState<{
    top: number;
    left: number;
    side: Side;
  } | null>(null);
  const enabled =
    content !== null &&
    content !== undefined &&
    content !== false &&
    content !== "";

  const clear = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  const show = (delay: number) => {
    if (!enabled) return;
    clear();
    timer.current = setTimeout(() => setOpen(true), delay);
  };
  const hide = React.useCallback(() => {
    clear();
    setOpen(false);
    setPlacement(null);
  }, []);

  // Hitung posisi setelah tooltip dirender (ukurannya baru diketahui).
  React.useLayoutEffect(() => {
    if (!open) return;
    // Ukur elemen anak yang terlihat (mis. tombol ikon rail 40px), bukan
    // pembungkusnya — pembungkus bisa lebih lebar dari anaknya.
    const target =
      (wrapRef.current?.firstElementChild as HTMLElement | null) ??
      wrapRef.current;
    const anchor = target?.getBoundingClientRect();
    const tip = tipRef.current?.getBoundingClientRect();
    if (!anchor || !tip) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const fits: Record<Side, boolean> = {
      top: anchor.top - tip.height - offset >= 4,
      bottom: anchor.bottom + tip.height + offset <= vh - 4,
      left: anchor.left - tip.width - offset >= 4,
      right: anchor.right + tip.width + offset <= vw - 4,
    };
    const opposite: Record<Side, Side> = {
      top: "bottom",
      bottom: "top",
      left: "right",
      right: "left",
    };
    const s = fits[side] || !fits[opposite[side]] ? side : opposite[side];
    let top: number;
    let left: number;
    if (s === "top" || s === "bottom") {
      top =
        s === "top" ? anchor.top - tip.height - offset : anchor.bottom + offset;
      left = anchor.left + anchor.width / 2 - tip.width / 2;
    } else {
      top = anchor.top + anchor.height / 2 - tip.height / 2;
      left =
        s === "left" ? anchor.left - tip.width - offset : anchor.right + offset;
    }
    left = Math.min(Math.max(4, left), vw - tip.width - 4);
    top = Math.min(Math.max(4, top), vh - tip.height - 4);
    setPlacement({ top, left, side: s });
  }, [open, side, content, offset]);

  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && hide();
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("resize", hide);
    };
  }, [open, hide]);

  React.useEffect(() => {
    if (!enabled) hide();
  }, [enabled, hide]);
  React.useEffect(() => clear, []);

  const child =
    enabled && React.isValidElement<{ "aria-describedby"?: string }>(children)
      ? React.cloneElement(children, {
          "aria-describedby": open
            ? [children.props["aria-describedby"], id].filter(Boolean).join(" ")
            : children.props["aria-describedby"],
        })
      : children;

  return (
    <span
      ref={wrapRef}
      className={cn("inline-flex", className)}
      onPointerEnter={(e) => e.pointerType === "mouse" && show(SHOW_DELAY)}
      onPointerLeave={hide}
      onPointerDown={hide}
      onFocus={(e) => {
        // Hanya fokus dari keyboard — bukan fokus akibat klik mouse.
        if ((e.target as HTMLElement).matches?.(":focus-visible")) show(0);
      }}
      onBlur={hide}
    >
      {child}
      {enabled &&
        open &&
        createPortal(
          <div
            ref={tipRef}
            id={id}
            role="tooltip"
            style={
              placement
                ? { top: placement.top, left: placement.left }
                : { top: -9999, left: -9999 }
            }
            className={cn(
              "pointer-events-none fixed z-[90] flex max-w-[16rem] items-center gap-2 rounded-lg bg-foreground px-2.5 py-1.5 text-xs font-medium leading-snug text-background shadow-lg",
              placement && "tooltip-pop",
            )}
          >
            <span className="min-w-0">{content}</span>
            {count !== undefined && (
              <span className="shrink-0 rounded-full bg-background/20 px-1.5 text-[10px] font-semibold tabular-nums">
                {count}
              </span>
            )}
            {shortcut && (
              <kbd className="shrink-0 rounded border border-background/25 px-1 font-sans text-[10px] font-semibold text-background/80">
                {shortcut}
              </kbd>
            )}
            {placement && <Arrow side={placement.side} />}
          </div>,
          document.body,
        )}
    </span>
  );
}

function Arrow({ side }: { side: Side }) {
  const pos: Record<Side, string> = {
    top: "left-1/2 top-full -translate-x-1/2 -translate-y-1/2",
    bottom: "left-1/2 bottom-full -translate-x-1/2 translate-y-1/2",
    left: "left-full top-1/2 -translate-x-1/2 -translate-y-1/2",
    right: "right-full top-1/2 translate-x-1/2 -translate-y-1/2",
  };
  return (
    <span
      aria-hidden
      className={cn(
        "absolute h-2 w-2 rotate-45 rounded-[1px] bg-foreground",
        pos[side],
      )}
    />
  );
}
