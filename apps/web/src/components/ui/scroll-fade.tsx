"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

const FADE = "2.5rem";

/**
 * Baris gulir horizontal (chip filter) yang tepinya memudar saat isinya meluap.
 * Memakai CSS mask — isi yang memudar, bukan lapisan warna — jadi cocok di atas
 * kartu maupun latar gradien halaman. Chip aktif (`aria-pressed=true`) digulir
 * ke dalam pandangan setiap `activeKey` berubah.
 */
export function ScrollFade({
  children,
  activeKey,
  className,
  label,
}: {
  children: React.ReactNode;
  activeKey?: string | number | null;
  className?: string;
  label?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false });

  const measure = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const left = el.scrollLeft > 4;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
    setEdges((prev) => (prev.left === left && prev.right === right ? prev : { left, right }));
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [measure]);

  useEffect(() => {
    ref.current
      ?.querySelector<HTMLElement>("[aria-pressed=true]")
      ?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
  }, [activeKey]);

  const mask =
    edges.left || edges.right
      ? `linear-gradient(to right, ${edges.left ? "transparent" : "#000"}, #000 ${FADE}, #000 calc(100% - ${FADE}), ${edges.right ? "transparent" : "#000"})`
      : undefined;

  return (
    <div
      ref={ref}
      role="group"
      aria-label={label}
      onScroll={measure}
      style={mask ? { maskImage: mask, WebkitMaskImage: mask } : undefined}
      className={cn("scrollbar-none flex min-w-0 scroll-px-10 overflow-x-auto overscroll-x-contain", className)}
    >
      {children}
    </div>
  );
}
