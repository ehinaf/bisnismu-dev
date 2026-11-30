"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

/**
 * Isian belum disimpan: muat ulang/tutup tab memakai dialog bawaan browser,
 * klik tautan di aplikasi memakai dialog konfirmasi sendiri.
 */
export function LeaveGuard({ when, title, description }: { when: boolean; title: string; description: string }) {
  const router = useRouter();
  const [leaveTo, setLeaveTo] = useState<string | null>(null);

  useEffect(() => {
    if (!when) return;
    function beforeUnload(e: BeforeUnloadEvent) {
      e.preventDefault();
    }
    function onClick(e: MouseEvent) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = (e.target as HTMLElement | null)?.closest("a[href]");
      if (!(link instanceof HTMLAnchorElement) || link.target === "_blank") return;
      const url = new URL(link.href);
      if (url.origin !== window.location.origin) return;
      if (url.pathname === window.location.pathname && url.search === window.location.search) return;
      e.preventDefault();
      e.stopPropagation();
      setLeaveTo(url.pathname + url.search + url.hash);
    }
    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [when]);

  return (
    <ConfirmDialog
      open={leaveTo !== null}
      title={title}
      description={description}
      confirmLabel="Tinggalkan"
      destructive
      onConfirm={() => {
        const to = leaveTo;
        setLeaveTo(null);
        if (to) router.push(to);
      }}
      onClose={() => setLeaveTo(null)}
    />
  );
}
