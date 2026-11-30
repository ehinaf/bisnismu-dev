"use client";

import { useEffect, useState } from "react";
import { CircleCheck, Wallet } from "lucide-react";
import { Breakdown, SlipActions } from "@/components/commissions/commission-slip";
import { Button } from "@/components/ui/button";
import { ErrorBanner } from "@/components/ui/error-banner";
import { Modal } from "@/components/ui/modal";
import { Skeleton, SkeletonRegion } from "@/components/ui/skeleton";
import { apiClient, ApiError } from "@/lib/api-client";
import { formatCurrency } from "@/lib/format";
import { useCashdrawer } from "@/lib/hooks/use-cashdrawer";
import { decimal } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { CommissionPayment, CommissionPayPreview } from "@/lib/types";

const dateOf = (iso: string) => new Date(iso).toLocaleDateString("id-ID", { day: "numeric", month: "short" });

export function CommissionPayModal({
  staff,
  outlet,
  onPaid,
  onClose,
}: {
  staff: { user_id: string; name: string };
  /** Outlet yang membayar: tempat pengeluaran & kas laci dicatat. */
  outlet: { id: string; name: string };
  onPaid: () => void;
  onClose: () => void;
}) {
  const [preview, setPreview] = useState<CommissionPayPreview | null>(null);
  const [result, setResult] = useState<CommissionPayment | null>(null);
  const [fromDrawer, setFromDrawer] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Menaikkan angka = muat ulang rincian (mis. saldo berubah saat dibayar).
  const [version, setVersion] = useState(0);
  const { session: drawer, refresh: refreshDrawer } = useCashdrawer();

  useEffect(() => {
    void refreshDrawer(outlet.id);
  }, [outlet.id, refreshDrawer]);

  useEffect(() => {
    let active = true;
    setPreview(null);
    apiClient
      .get<CommissionPayPreview>(`/commissions/pay-preview/${staff.user_id}`)
      .then((data) => active && setPreview(data))
      .catch((err) => active && setError(err instanceof ApiError ? err.message : "Gagal memuat rincian komisi."));
    return () => {
      active = false;
    };
  }, [staff.user_id, version]);

  const drawerBalance = drawer?.summary?.expected_balance;
  const overdraw =
    fromDrawer && !!preview && drawerBalance !== undefined && decimal(preview.amount).greaterThan(drawerBalance);
  const payable = !!preview && Number(preview.amount) > 0;

  async function pay() {
    if (!preview) return;
    setSaving(true);
    setError(null);
    try {
      const paid = await apiClient.post<CommissionPayment>("/commissions/pay", {
        user_id: staff.user_id,
        amount: Number(preview.amount),
        outlet_id: outlet.id,
        paid_from_drawer: fromDrawer || undefined,
      });
      if (fromDrawer) void refreshDrawer(outlet.id);
      setResult(paid);
      onPaid();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal mencatat pembayaran komisi.");
      if (err instanceof ApiError && err.status === 409) setVersion((v) => v + 1);
    } finally {
      setSaving(false);
    }
  }

  if (result) {
    return (
      <Modal open onClose={onClose} title="Komisi dibayar" description={staff.name}>
        <div className="flex flex-col gap-4">
          <p role="status" className="flex items-start gap-2 rounded-xl bg-success/10 px-3 py-2.5 text-sm text-success">
            <CircleCheck aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
            Tercatat di Pengeluaran {outlet.name}
            {fromDrawer ? " dan sebagai Kas Keluar di laci." : "."}
          </p>
          <Breakdown value={result} totalLabel="Total dibayar" />
          <SlipActions slip={{ ...result, name: staff.name }} outletName={outlet.name} />
          <Button type="button" onClick={onClose}>
            Selesai
          </Button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal open onClose={onClose} title="Bayar komisi" description={staff.name}>
      <div className="flex flex-col gap-4">
        {error && <ErrorBanner message={error} />}
        {preview ? (
          <>
            <p className="text-sm text-muted-foreground">
              Semua komisi yang belum dibayar sejak {dateOf(preview.first_at)} sampai {dateOf(preview.last_at)}, dari
              seluruh outlet.
            </p>
            <Breakdown value={preview} totalLabel="Dibayarkan" />
            <label
              className={cn(
                "flex items-start gap-3 rounded-xl border px-3 py-2.5",
                fromDrawer ? "border-primary bg-primary/5" : "border-border",
                drawer || fromDrawer ? "cursor-pointer" : "cursor-not-allowed",
              )}
            >
              <input
                type="checkbox"
                checked={fromDrawer}
                disabled={!drawer && !fromDrawer}
                onChange={(e) => setFromDrawer(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[hsl(var(--primary))]"
              />
              <span className="min-w-0">
                <span className="block text-sm font-medium">Dibayar dari uang laci</span>
                <span className="block text-xs text-muted-foreground">
                  {drawer
                    ? "Sekaligus dicatat sebagai Kas Keluar di shift yang sedang terbuka."
                    : "Laci outlet ini belum dibuka — buka shift dulu untuk memakai pilihan ini."}
                </span>
                {overdraw && (
                  <span className="mt-1 block text-xs font-medium text-destructive">
                    Melebihi uang yang seharusnya ada di laci ({formatCurrency(drawerBalance)}).
                  </span>
                )}
              </span>
            </label>
            <p className="text-xs text-muted-foreground">
              Otomatis dicatat sebagai pengeluaran <span className="font-medium">{outlet.name}</span> (kategori Komisi
              staf) dan tidak bisa dibatalkan dari sini.
            </p>
          </>
        ) : (
          !error && (
            <SkeletonRegion label="Memuat rincian komisi" className="flex flex-col gap-3">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-28 rounded-xl" />
            </SkeletonRegion>
          )
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Batal
          </Button>
          <Button type="button" disabled={!payable || saving} onClick={() => void pay()}>
            <Wallet aria-hidden className="h-4 w-4" />
            {saving ? "Memproses..." : payable ? `Bayar ${formatCurrency(preview.amount)}` : "Bayar"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
