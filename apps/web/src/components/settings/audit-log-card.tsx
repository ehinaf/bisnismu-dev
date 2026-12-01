"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, ScrollText, SearchX } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable, DataTableSkeleton, type Column } from "@/components/ui/data-table";
import { DATE_PRESETS, DateRangeFilter, rangeLabel, type DateRange } from "@/components/ui/date-range";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBanner } from "@/components/ui/error-banner";
import { FilterChips } from "@/components/ui/filter-chips";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { apiClient, ApiError } from "@/lib/api-client";
import {
  AUDIT_ALERT_ACTIONS,
  AUDIT_GROUPS,
  auditChanges,
  describeActivity,
  roleLabel,
  type AuditGroupId,
} from "@/lib/audit";
import { cn } from "@/lib/utils";
import type { AuditLogEntry, AuditLogPage } from "@/lib/types";

interface Filters {
  range: DateRange;
  group: AuditGroupId | "all";
  userId: string;
}

const PAGE_SIZE = 50;
const PRESETS = [
  DATE_PRESETS.today,
  DATE_PRESETS.yesterday,
  DATE_PRESETS.week,
  DATE_PRESETS.month,
  DATE_PRESETS.thisMonth,
  DATE_PRESETS.lastMonth,
];
const GROUP_CHIPS = [{ value: "all" as const, label: "Semua" }, ...AUDIT_GROUPS.map((g) => ({ value: g.id, label: g.label }))];
const initialFilters = (): Filters => ({ range: DATE_PRESETS.week.range(), group: "all", userId: "" });

const timeLabel = (iso: string) =>
  new Date(iso).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const fullTime = (iso: string) =>
  new Date(iso).toLocaleString("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
const actorName = (row: AuditLogEntry) => row.user?.name ?? "Server";

function ActionTitle({ row }: { row: AuditLogEntry }) {
  const { title } = describeActivity(row);
  return AUDIT_ALERT_ACTIONS.has(row.action) ? (
    <Badge variant="danger">{title}</Badge>
  ) : (
    <span className="font-medium">{title}</span>
  );
}

function Subject({ row, onNavigate }: { row: AuditLogEntry; onNavigate?: () => void }) {
  const { subject, href } = describeActivity(row);
  if (!subject) return <span className="text-muted-foreground">—</span>;
  return href ? (
    <Link
      href={href}
      onClick={(e) => {
        e.stopPropagation();
        onNavigate?.();
      }}
      className="text-primary hover:underline"
    >
      {subject}
    </Link>
  ) : (
    <span>{subject}</span>
  );
}

/** Jejak semua aksi sensitif usaha (audit_logs) — hanya pemilik & admin. */
export function AuditLogCard() {
  const [filters, setFilters] = useState<Filters>(initialFilters);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<AuditLogPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<AuditLogEntry | null>(null);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const request = ++latest.current;
    setLoading(true);
    setError(null);
    const params = new URLSearchParams({
      from: filters.range.from,
      to: filters.range.to,
      page: String(page),
      page_size: String(PAGE_SIZE),
    });
    const group = AUDIT_GROUPS.find((g) => g.id === filters.group);
    if (group) params.set("actions", group.actions.join(","));
    if (filters.userId) params.set("user_id", filters.userId);
    try {
      const result = await apiClient.get<AuditLogPage>(`/tenant/audit-logs?${params}`);
      if (request === latest.current) setData(result);
    } catch (err) {
      if (request !== latest.current) return;
      setData(null);
      setError(err instanceof ApiError ? err.message : "Gagal memuat log aktivitas.");
    } finally {
      if (request === latest.current) setLoading(false);
    }
  }, [filters, page]);

  useEffect(() => {
    void load();
  }, [load]);

  function change(patch: Partial<Filters>) {
    setFilters((current) => ({ ...current, ...patch }));
    setPage(1);
  }

  const columns: Array<Column<AuditLogEntry>> = [
    {
      key: "time",
      header: "Waktu",
      cell: (r) => <span className="whitespace-nowrap text-muted-foreground">{timeLabel(r.created_at)}</span>,
    },
    { key: "action", header: "Aktivitas", cell: (r) => <ActionTitle row={r} /> },
    { key: "subject", header: "Data", cell: (r) => <Subject row={r} /> },
    {
      key: "detail",
      header: "Rincian",
      from: "lg",
      cell: (r) => <span className="line-clamp-2 text-muted-foreground">{describeActivity(r).detail || "—"}</span>,
    },
    {
      key: "actor",
      header: "Oleh",
      cell: (r) => (
        <span className="block whitespace-nowrap">
          <span className="block">{actorName(r)}</span>
          {r.user && <span className="block text-xs text-muted-foreground">{roleLabel(r.user.role)}</span>}
        </span>
      ),
    },
  ];

  const pages = data ? Math.max(1, Math.ceil(data.total / data.page_size)) : 1;
  const filtered = filters.group !== "all" || filters.userId !== "";

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>Log Aktivitas</CardTitle>
          <CardDescription className="mt-1.5">
            Jejak aksi penting semua pengguna: pembatalan, refund, ubah harga, penyesuaian stok, kas manual, dan
            perubahan akses. Catatan tidak bisa diubah atau dihapus dari aplikasi.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <DateRangeFilter
            value={filters.range}
            onChange={(range) => change({ range })}
            presets={PRESETS}
            idPrefix="audit"
          />
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <FilterChips
              label="Jenis aktivitas"
              options={GROUP_CHIPS}
              value={filters.group}
              onChange={(group) => change({ group })}
              className="min-w-0 flex-1"
            />
            <Select
              aria-label="Dilakukan oleh"
              value={filters.userId}
              onChange={(e) => change({ userId: e.target.value })}
              className="h-10 rounded-xl sm:w-52"
            >
              <option value="">Semua pengguna</option>
              {data?.actors.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </Select>
          </div>
        </CardContent>
      </Card>

      {error && <ErrorBanner message={error} onRetry={() => void load()} />}

      {!data ? (
        loading && <DataTableSkeleton label="Memuat log aktivitas" />
      ) : data.rows.length === 0 ? (
        <EmptyState
          icon={filtered ? SearchX : ScrollText}
          title={filtered ? "Tidak ada aktivitas yang cocok" : "Belum ada aktivitas tercatat"}
          description={`Periode ${rangeLabel(filters.range)}. Ubah tanggal atau filter.`}
          action={
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setFilters(initialFilters());
                setPage(1);
              }}
            >
              Reset filter
            </Button>
          }
        />
      ) : (
        <div aria-busy={loading} className={cn("transition-opacity", loading && "opacity-60")}>
          <DataTable
            label="Log aktivitas"
            columns={columns}
            rows={data.rows}
            rowKey={(r) => r.id}
            rowLabel={(r) => `${describeActivity(r).title} ${timeLabel(r.created_at)}`}
            onRowClick={setOpen}
            mobile={(r) => {
              const info = describeActivity(r);
              return (
                <span className="flex flex-col gap-0.5">
                  <span className="flex items-center justify-between gap-3">
                    <ActionTitle row={r} />
                    <span className="shrink-0 text-xs text-muted-foreground">{timeLabel(r.created_at)}</span>
                  </span>
                  {info.subject && <span className="truncate text-sm">{info.subject}</span>}
                  {info.detail && <span className="text-xs text-muted-foreground">{info.detail}</span>}
                  <span className="text-xs text-muted-foreground">oleh {actorName(r)}</span>
                </span>
              );
            }}
            footer={
              <>
                <span className="tabular-nums">
                  {(data.page - 1) * data.page_size + 1}–{(data.page - 1) * data.page_size + data.rows.length} dari{" "}
                  {data.total.toLocaleString("id-ID")} aktivitas
                </span>
                {pages > 1 && (
                  <span className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      className="rounded-lg"
                      disabled={loading || page <= 1}
                      onClick={() => setPage((p) => p - 1)}
                    >
                      <ChevronLeft aria-hidden className="h-4 w-4" /> Sebelumnya
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="rounded-lg"
                      disabled={loading || page >= pages}
                      onClick={() => setPage((p) => p + 1)}
                    >
                      Berikutnya <ChevronRight aria-hidden className="h-4 w-4" />
                    </Button>
                  </span>
                )}
              </>
            }
          />
        </div>
      )}

      <AuditDetailModal entry={open} onClose={() => setOpen(null)} />
    </div>
  );
}

function AuditDetailModal({ entry, onClose }: { entry: AuditLogEntry | null; onClose: () => void }) {
  const info = entry ? describeActivity(entry) : null;
  const changes = entry ? auditChanges(entry) : [];
  const hasBefore = changes.some((c) => c.before !== null);
  return (
    <Modal
      open={entry !== null}
      onClose={onClose}
      title={info?.title ?? "Aktivitas"}
      description={entry ? fullTime(entry.created_at) : undefined}
      className="max-w-lg"
    >
      {entry && info && (
        <div className="flex flex-col gap-4 text-sm">
          <dl className="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-3 gap-y-2">
            <dt className="text-muted-foreground">Data</dt>
            <dd>
              <Subject row={entry} onNavigate={onClose} />
            </dd>
            <dt className="text-muted-foreground">Oleh</dt>
            <dd>
              {actorName(entry)}
              {entry.user && <span className="text-muted-foreground"> · {roleLabel(entry.user.role)}</span>}
            </dd>
            {entry.ip_address && (
              <>
                <dt className="text-muted-foreground">Alamat IP</dt>
                <dd className="tabular-nums">{entry.ip_address}</dd>
              </>
            )}
          </dl>

          {changes.length > 0 ? (
            <div className="overflow-hidden rounded-xl border border-border">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/40 text-left text-xs text-muted-foreground">
                    <th scope="col" className="px-3 py-2 font-medium">
                      Isian
                    </th>
                    {hasBefore && (
                      <th scope="col" className="px-3 py-2 font-medium">
                        Sebelum
                      </th>
                    )}
                    <th scope="col" className="px-3 py-2 font-medium">
                      {hasBefore ? "Sesudah" : "Nilai"}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {changes.map((c) => (
                    <tr key={c.key} className="border-b border-border last:border-0 align-top">
                      <th scope="row" className="px-3 py-2 text-left font-normal text-muted-foreground">
                        {c.label}
                      </th>
                      {hasBefore && <td className="px-3 py-2">{c.before ?? "—"}</td>}
                      <td className={cn("break-words px-3 py-2", c.changed && "font-semibold")}>
                        {c.after ?? "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-muted-foreground">Tidak ada rincian isian untuk aktivitas ini.</p>
          )}
        </div>
      )}
    </Modal>
  );
}
