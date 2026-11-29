"use client";

import { useState } from "react";
import { Wallet } from "lucide-react";
import { cn } from "@/lib/utils";
import type { AuthUser } from "@/lib/auth";
import { useCashdrawer } from "@/lib/hooks/use-cashdrawer";
import { CloseShiftDialog, OpenShiftDialog } from "@/components/shell/shift-dialogs";

// Panel "Kasir Aktif" + status shift (sesi kas/laci) di bagian bawah sidebar.
export function ShiftPanel({ user, compact = false }: { user: AuthUser | null; compact?: boolean }) {
  const { session } = useCashdrawer();
  const [dialog, setDialog] = useState<"open" | "close" | null>(null);

  if (!user) return null;

  const isOpen = session?.status === "open";
  const openedTime = isOpen
    ? new Date(session.opened_at).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })
    : null;

  const dialogs = (
    <>
      <OpenShiftDialog open={dialog === "open"} onClose={() => setDialog(null)} />
      <CloseShiftDialog open={dialog === "close"} onClose={() => setDialog(null)} />
    </>
  );

  // Rail kasir: satu tombol laci dengan titik status; nama kasir ada di topbar.
  if (compact) {
    const label = isOpen ? "Tutup Shift" : "Buka Shift";
    return (
      <div className="flex border-t border-border px-3 pt-3">
        <button
          type="button"
          onClick={() => setDialog(isOpen ? "close" : "open")}
          aria-label={label}
          title={isOpen ? `Shift buka sejak ${openedTime} — ${label}` : `Shift belum dibuka — ${label}`}
          className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <Wallet className="h-[18px] w-[18px]" />
          <span
            className={cn(
              "absolute right-2 top-2 h-2.5 w-2.5 rounded-full ring-2 ring-card",
              isOpen ? "bg-success" : "bg-muted-foreground/50",
            )}
          />
        </button>
        {dialogs}
      </div>
    );
  }

  // Kartu bertinta di dasar sidebar (seperti kartu "bantuan" pada contoh desain).
  return (
    <div className="mx-3 mb-3 rounded-xl border border-primary/15 bg-primary/5 p-3">
      <div className="flex items-center gap-2">
        <span className={cn("h-2 w-2 shrink-0 rounded-full", isOpen ? "bg-success" : "bg-muted-foreground/40")} />
        <p className="text-sm font-semibold text-foreground">{isOpen ? "Shift berjalan" : "Shift belum dibuka"}</p>
      </div>
      <p className="mt-0.5 truncate pl-4 text-xs text-muted-foreground">
        {isOpen ? `Sejak ${openedTime}` : "Laci belum menerima tunai"}
      </p>

      {isOpen ? (
        <button
          type="button"
          onClick={() => setDialog("close")}
          className="mt-2.5 h-9 w-full rounded-lg border border-border bg-card text-sm font-medium text-destructive transition-colors hover:bg-destructive/10"
        >
          Tutup Shift
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setDialog("open")}
          className="mt-2.5 h-9 w-full rounded-lg bg-primary text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90"
        >
          Buka Shift
        </button>
      )}

      {dialogs}
    </div>
  );
}
