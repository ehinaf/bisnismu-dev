"use client";

import { useEffect, useId, useRef } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// Modal bisa bertumpuk (mis. voucher di atas sheet keranjang) — scroll halaman
// baru dibuka lagi setelah modal terakhir tertutup.
let scrollLocks = 0;

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  className,
  bodyClassName,
  dismissible = true,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  /** Teks kecil di bawah judul (konteks singkat). */
  description?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  /** false = sedang memproses: tombol tutup hilang, Escape & klik latar diabaikan. */
  dismissible?: boolean;
}) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const restoreFocusRef = useRef<HTMLElement | null>(null);

  // Simpan elemen pembuka saat render pertama dalam keadaan terbuka — sebelum
  // autoFocus milik isi modal memindahkan fokus — untuk dikembalikan saat tutup.
  if (open && !restoreFocusRef.current && typeof document !== "undefined") {
    restoreFocusRef.current = document.activeElement as HTMLElement | null;
  }

  useEffect(() => {
    if (!open) return;
    const panel = panelRef.current;
    if (panel && !panel.contains(document.activeElement)) panel.focus();
    if (scrollLocks++ === 0) {
      // Ganti lebar scrollbar yang hilang dengan padding supaya halaman tidak bergeser.
      const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
      document.body.style.overflow = "hidden";
      if (scrollbarWidth > 0) document.body.style.paddingRight = `${scrollbarWidth}px`;
    }

    return () => {
      if (--scrollLocks === 0) {
        document.body.style.overflow = "";
        document.body.style.paddingRight = "";
      }
      // Panel masih terpasang = StrictMode menjalankan ulang efek, bukan modal ditutup.
      // Nilai ref SAAT cleanup memang yang dibutuhkan di sini (bukan salinan saat efek jalan).
      // eslint-disable-next-line react-hooks/exhaustive-deps
      if (panelRef.current?.isConnected) return;
      const opener = restoreFocusRef.current;
      restoreFocusRef.current = null;
      if (opener && document.contains(opener)) opener.focus();
    };
  }, [open]);

  // Isi yang sedang terfokus biasanya hilang saat modal dikunci — pindahkan fokus
  // ke panel supaya Tab tetap terjebak di dalam modal.
  useEffect(() => {
    if (open && !dismissible) panelRef.current?.focus();
  }, [open, dismissible]);

  if (!open) return null;

  // Escape & Tab ditangani di panel (bukan document) supaya modal bertumpuk
  // hanya menutup/menjebak fokus di modal paling atas.
  function handleKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    if (e.key === "Escape") {
      e.stopPropagation();
      if (dismissible) onClose();
      return;
    }
    if (e.key !== "Tab" || !panelRef.current) return;
    e.stopPropagation();
    const focusable = [...panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
    if (focusable.length === 0) {
      e.preventDefault();
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement;
    if (e.shiftKey && (active === first || active === panelRef.current)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      first.focus();
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
      <div
        className="modal-backdrop absolute inset-0 bg-slate-950/45 backdrop-blur-[2px]"
        onClick={dismissible ? onClose : undefined}
        // Klik latar saat terkunci tidak boleh melempar fokus keluar modal.
        onMouseDown={dismissible ? undefined : (e) => e.preventDefault()}
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onKeyDown={handleKeyDown}
        className={cn(
          "modal-panel relative flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-border bg-card shadow-2xl outline-none sm:max-h-[90dvh] sm:max-w-md sm:rounded-2xl",
          className,
        )}
      >
        <header className="flex shrink-0 items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div className="min-w-0 leading-tight">
            <h2 id={titleId} className="text-base font-semibold text-foreground">
              {title}
            </h2>
            {description && <p className="mt-1 truncate text-sm text-muted-foreground">{description}</p>}
          </div>
          {dismissible && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup"
              className="-mr-1.5 -mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </header>
        <div className={cn("min-h-0 flex-1 overflow-y-auto overscroll-contain p-5", bodyClassName)}>{children}</div>
      </div>
    </div>
  );
}
