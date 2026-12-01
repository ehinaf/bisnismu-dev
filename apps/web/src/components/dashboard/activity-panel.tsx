"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Panel, PanelLink, Empty } from "@/components/reports/report-panels";
import { Button } from "@/components/ui/button";
import { SkeletonRows, SkeletonRegion } from "@/components/ui/skeleton";
import { apiClient, ApiError } from "@/lib/api-client";
import { describeActivity } from "@/lib/audit";
import type { DashboardActivity } from "@/lib/types";

const when = (iso: string) =>
  new Date(iso).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

const INITIAL = 6;

/** Jejak aksi sensitif seluruh usaha (pemilik & admin). `refreshKey` berubah = muat ulang. */
export function ActivityPanel({ refreshKey }: { refreshKey: string }) {
  const [items, setItems] = useState<DashboardActivity["items"] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (before?: string) => {
    setError(null);
    setLoading(true);
    try {
      const page = await apiClient.get<DashboardActivity>(
        `/dashboard/activity${before ? `?before=${encodeURIComponent(before)}` : ""}`,
      );
      setItems((current) => (before ? [...(current ?? []), ...page.items] : page.items));
      setNext(page.next_before);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal memuat aktivitas.");
    } finally {
      setLoading(false);
    }
  }, []);

  // Selagi daftar dibuka, penyegaran otomatis tidak mengulang dari awal.
  useEffect(() => {
    if (!expanded) void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshKey, load]);

  const shown = expanded ? (items ?? []) : (items ?? []).slice(0, INITIAL);

  return (
    <Panel
      title="Aktivitas sensitif"
      hint="Pembatalan, refund, ubah harga, stok, dan izin — semua outlet"
      action={<PanelLink href="/settings#aktivitas">Log lengkap</PanelLink>}
    >
      {error ? (
        <p className="text-sm text-destructive">{error}</p>
      ) : items === null ? (
        <SkeletonRegion label="Memuat aktivitas">
          <SkeletonRows rows={4} />
        </SkeletonRegion>
      ) : items.length === 0 ? (
        <Empty>Belum ada aktivitas sensitif.</Empty>
      ) : (
        <>
          <ul className="flex flex-col divide-y divide-border">
            {shown.map((entry) => {
              const info = describeActivity(entry);
              return (
                <li key={entry.id} className="py-2.5 text-sm first:pt-0">
                  <p>
                    <span className="font-medium">{info.title}</span>
                    {info.subject && (
                      <>
                        {" · "}
                        {info.href ? (
                          <Link href={info.href} className="text-primary hover:underline">
                            {info.subject}
                          </Link>
                        ) : (
                          info.subject
                        )}
                      </>
                    )}
                  </p>
                  {info.detail && <p className="text-xs text-muted-foreground">{info.detail}</p>}
                  <p className="text-xs text-muted-foreground">
                    {entry.user?.name ?? "Sistem"} · {when(entry.created_at)}
                  </p>
                </li>
              );
            })}
          </ul>
          {!expanded && (items.length > INITIAL || next) ? (
            <button
              type="button"
              onClick={() => setExpanded(true)}
              className="mt-2 self-start text-sm font-medium text-primary hover:underline"
            >
              Lihat lebih banyak
            </button>
          ) : (
            expanded && (
              <div className="mt-3 flex gap-2">
                {next && (
                  <Button size="sm" variant="outline" disabled={loading} onClick={() => void load(next)}>
                    {loading ? "Memuat..." : "Muat lebih lama"}
                  </Button>
                )}
                <Button size="sm" variant="ghost" onClick={() => setExpanded(false)}>
                  Ringkas
                </Button>
              </div>
            )
          )}
        </>
      )}
    </Panel>
  );
}
