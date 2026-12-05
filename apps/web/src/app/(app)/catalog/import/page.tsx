"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { CheckCircle2, ClipboardPaste, Download, FileUp, RotateCcw, Upload } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DataTable, type Column } from "@/components/ui/data-table";
import { ErrorBanner } from "@/components/ui/error-banner";
import { FilterChips } from "@/components/ui/filter-chips";
import { Label } from "@/components/ui/label";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { Select } from "@/components/ui/select";
import { apiClient, ApiError } from "@/lib/api-client";
import { saveBlob } from "@/lib/download";
import { formatCurrency } from "@/lib/format";
import { useManagementGuard } from "@/lib/hooks/use-management-guard";
import {
  IMPORT_COLUMNS,
  ImportFormatError,
  importTemplate,
  parseImport,
  type ParsedImport,
} from "@/lib/product-import";
import { formatQuantity } from "@/lib/stock";
import { useOutletStore } from "@/lib/stores/outlet-store";
import { toast } from "@/lib/stores/toast-store";
import { cn } from "@/lib/utils";
import type { ImportItemRow, ImportItemsResult, ImportRowStatus } from "@/lib/types";

type Filter = "all" | ImportRowStatus;

interface PreviewRow {
  line: number;
  name: string;
  status: ImportRowStatus;
  errors: string[];
  warnings: string[];
  data: ImportItemRow | null;
}

const STATUS: Record<ImportRowStatus, { label: string; variant: "success" | "muted" | "danger" }> = {
  create: { label: "Baru", variant: "success" },
  skip: { label: "Dilewati", variant: "muted" },
  error: { label: "Bermasalah", variant: "danger" },
};
const TYPE_LABEL = { product: "Barang", service: "Jasa", ingredient: "Bahan" } as const;
const MAX_FILE_BYTES = 2 * 1024 * 1024;

export default function ImportProductsPage() {
  const ready = useManagementGuard();
  const outlets = useOutletStore((s) => s.outlets).filter((o) => o.is_active);
  const activeOutletId = useOutletStore((s) => s.activeOutletId);
  const [outletId, setOutletId] = useState("");
  const [source, setSource] = useState<{ label: string; text: string } | null>(null);
  const [paste, setPaste] = useState("");
  const [pasteOpen, setPasteOpen] = useState(false);
  const [parsed, setParsed] = useState<ParsedImport | null>(null);
  const [preview, setPreview] = useState<ImportItemsResult | null>(null);
  const [checking, setChecking] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [confirmSkip, setConfirmSkip] = useState(false);
  const [done, setDone] = useState<ImportItemsResult | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const request = useRef(0);

  useEffect(() => {
    if (!outletId && activeOutletId) setOutletId(activeOutletId);
  }, [activeOutletId, outletId]);

  const hasStock = !!parsed?.rows.some((r) => r.stock && Number(r.stock) > 0);

  // Baca ulang & periksa di server setiap sumber data atau outlet berubah.
  useEffect(() => {
    if (!source) return;
    let result: ParsedImport;
    try {
      result = parseImport(source.text);
    } catch (err) {
      setParsed(null);
      setPreview(null);
      setError(err instanceof ImportFormatError ? err.message : "File tidak bisa dibaca.");
      return;
    }
    setParsed(result);
    setError(null);
    setFilter("all");
    if (result.rows.length === 0) {
      setPreview(null);
      return;
    }
    const id = ++request.current;
    setChecking(true);
    const withStock = result.rows.some((r) => r.stock && Number(r.stock) > 0);
    apiClient
      .post<ImportItemsResult>("/catalog/items/import", {
        dry_run: true,
        rows: result.rows,
        ...(withStock && outletId ? { outlet_id: outletId } : {}),
      })
      .then((res) => id === request.current && setPreview(res))
      .catch((err) => {
        if (id !== request.current) return;
        setPreview(null);
        setError(err instanceof ApiError ? err.message : "Gagal memeriksa data.");
      })
      .finally(() => id === request.current && setChecking(false));
  }, [source, outletId]);

  const rows = useMemo<PreviewRow[]>(() => {
    if (!parsed) return [];
    const server = new Map(preview?.rows.map((r) => [r.line, r]));
    const data = new Map(parsed.rows.map((r) => [r.line, r]));
    const lines = [...new Set([...parsed.rows.map((r) => r.line), ...parsed.rowErrors.keys()])].sort((a, b) => a - b);
    return lines.map((line) => {
      const local = parsed.rowErrors.get(line);
      if (local) return { line, name: local.name, status: "error", errors: local.errors, warnings: [], data: null };
      const s = server.get(line);
      const row = data.get(line)!;
      return {
        line,
        name: row.name,
        status: s?.status ?? "create",
        errors: s?.errors ?? [],
        warnings: s?.warnings ?? [],
        data: row,
      };
    });
  }, [parsed, preview]);

  const counts = useMemo(() => {
    const c = { create: 0, skip: 0, error: 0 };
    for (const r of rows) c[r.status]++;
    return c;
  }, [rows]);
  const shown = filter === "all" ? rows : rows.filter((r) => r.status === filter);
  const toCreate = rows.filter((r) => r.status === "create" && r.data).map((r) => r.data!);

  async function readFile(file: File) {
    if (file.size > MAX_FILE_BYTES) {
      setError("File terlalu besar (maksimal 2 MB).");
      return;
    }
    if (/\.xlsx?$/i.test(file.name)) {
      setError("File Excel (.xlsx) belum bisa dibaca langsung. Di Excel pilih File → Simpan sebagai → CSV, atau salin sel lalu tempel.");
      return;
    }
    setSource({ label: file.name, text: await file.text() });
  }

  async function runImport() {
    setConfirmSkip(false);
    if (toCreate.length === 0) return;
    setImporting(true);
    setError(null);
    try {
      const result = await apiClient.post<ImportItemsResult>("/catalog/items/import", {
        rows: toCreate,
        ...(toCreate.some((r) => r.stock && Number(r.stock) > 0) && outletId ? { outlet_id: outletId } : {}),
      });
      setDone(result);
      toast.success(`${result.imported} produk ditambahkan`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Impor gagal. Tidak ada produk yang disimpan.");
    } finally {
      setImporting(false);
    }
  }

  function reset() {
    request.current++;
    setSource(null);
    setParsed(null);
    setPreview(null);
    setPaste("");
    setPasteOpen(false);
    setError(null);
    setDone(null);
    if (fileRef.current) fileRef.current.value = "";
  }

  if (!ready) return null;

  const columns: Array<Column<PreviewRow>> = [
    { key: "line", header: "Baris", cell: (r) => <span className="tabular-nums text-muted-foreground">{r.line}</span> },
    {
      key: "name",
      header: "Produk",
      cell: (r) => (
        <span className="block">
          <span className="block font-medium">{r.name}</span>
          {r.data && (
            <span className="block text-xs text-muted-foreground">
              {[r.data.type && TYPE_LABEL[r.data.type], r.data.category, r.data.sku].filter(Boolean).join(" · ") ||
                "—"}
            </span>
          )}
        </span>
      ),
    },
    {
      key: "price",
      header: "Harga jual",
      align: "right",
      cell: (r) => (r.data ? formatCurrency(r.data.price) : "—"),
    },
    {
      key: "cost",
      header: "Modal",
      align: "right",
      from: "lg",
      cell: (r) => (r.data?.cost ? formatCurrency(r.data.cost) : "—"),
    },
    {
      key: "stock",
      header: "Stok awal",
      align: "right",
      from: "lg",
      cell: (r) =>
        r.data?.stock ? `${formatQuantity(r.data.stock)}${r.data.unit ? ` ${r.data.unit}` : ""}` : "—",
    },
    { key: "status", header: "Status", cell: (r) => <StatusCell row={r} /> },
  ];

  return (
    <Page width="full">
      <PageHeader
        title="Impor Produk"
        description="Masukkan banyak produk sekaligus dari Excel atau Google Sheets"
        backHref="/catalog"
        backLabel="Produk"
      />

      {done ? (
        <Card className="mx-auto w-full max-w-xl">
          <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
            <CheckCircle2 aria-hidden className="h-10 w-10 text-success" />
            <h2 className="text-lg font-semibold">{done.imported.toLocaleString("id-ID")} produk ditambahkan</h2>
            <p className="text-sm text-muted-foreground">
              {[
                done.skip > 0 && `${done.skip} sudah ada dan dilewati`,
                done.new_categories.length > 0 && `kategori baru: ${done.new_categories.join(", ")}`,
                done.new_units.length > 0 && `satuan baru: ${done.new_units.join(", ")}`,
              ]
                .filter(Boolean)
                .join(" · ") || "Produk siap dijual di kasir."}
            </p>
            <div className="mt-2 flex flex-wrap justify-center gap-2">
              <Link href="/catalog" className={buttonVariants()}>
                Lihat Produk
              </Link>
              <Button variant="outline" onClick={reset}>
                Impor file lain
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[22rem_minmax(0,1fr)] xl:gap-6">
          <div className="flex flex-col gap-4 xl:sticky xl:top-4">
            <Card>
              <CardHeader>
                <CardTitle>1. Siapkan data</CardTitle>
                <CardDescription className="mt-1.5">
                  Baris pertama berisi judul kolom. Urutan kolom bebas; minimal Nama dan Harga jual.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                <Button variant="outline" onClick={() => saveBlob(importTemplate(), "template-impor-produk.csv")}>
                  <Download className="h-4 w-4" /> Unduh template
                </Button>
                <dl className="flex flex-col gap-1.5 text-sm">
                  {IMPORT_COLUMNS.map((c) => (
                    <div key={c.field} className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-2">
                      <dt className="font-medium">
                        {c.header}
                        {c.required && <span className="text-destructive"> *</span>}
                      </dt>
                      <dd className="text-muted-foreground">{c.hint}</dd>
                    </div>
                  ))}
                </dl>
                <p className="text-xs text-muted-foreground">
                  Produk yang namanya sudah ada di katalog dilewati, jadi file yang sama aman diimpor ulang setelah
                  menambah baris baru.
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>2. Masukkan data</CardTitle>
                <CardDescription className="mt-1.5">
                  Pilih file CSV (Excel: Simpan sebagai → CSV), atau salin sel di Excel/Google Sheets lalu tempel.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                <input
                  ref={fileRef}
                  type="file"
                  accept=".csv,.tsv,.txt,text/csv,text/plain,.xlsx,.xls"
                  className="sr-only"
                  id="import-file"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void readFile(file);
                  }}
                />
                <div className="grid grid-cols-2 gap-2">
                  <Button onClick={() => fileRef.current?.click()}>
                    <FileUp className="h-4 w-4" /> Pilih file
                  </Button>
                  <Button variant="outline" aria-expanded={pasteOpen} onClick={() => setPasteOpen((v) => !v)}>
                    <ClipboardPaste className="h-4 w-4" /> Tempel
                  </Button>
                </div>
                {pasteOpen && (
                  <div className="flex flex-col gap-2">
                    <Label htmlFor="import-paste">Tempel sel dari spreadsheet (termasuk baris judul)</Label>
                    <textarea
                      id="import-paste"
                      value={paste}
                      onChange={(e) => setPaste(e.target.value)}
                      rows={6}
                      spellCheck={false}
                      placeholder={"Nama\tHarga jual\tStok awal\nKopi Susu\t18000\t"}
                      className="w-full rounded-xl border border-input bg-card px-3 py-2 font-mono text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />
                    <Button
                      variant="secondary"
                      disabled={!paste.trim()}
                      onClick={() => setSource({ label: "Data tempelan", text: paste })}
                    >
                      Periksa data
                    </Button>
                  </div>
                )}
                {source && (
                  <p className="flex items-center justify-between gap-2 rounded-xl bg-muted/50 px-3 py-2 text-sm">
                    <span className="min-w-0 truncate">{source.label}</span>
                    <button type="button" onClick={reset} className="shrink-0 font-medium text-primary hover:underline">
                      Ganti
                    </button>
                  </p>
                )}
                {hasStock && outlets.length > 0 && (
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="import-outlet">Stok awal masuk ke outlet</Label>
                    <Select
                      id="import-outlet"
                      value={outletId}
                      onChange={(e) => setOutletId(e.target.value)}
                      className="h-10 rounded-xl"
                    >
                      {outlets.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.name}
                        </option>
                      ))}
                    </Select>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          <div className="flex min-w-0 flex-col gap-4">
            {error && <ErrorBanner message={error} />}

            {!parsed ? (
              <Card>
                <CardContent className="flex flex-col items-center gap-2 py-14 text-center">
                  <Upload aria-hidden className="h-8 w-8 text-muted-foreground" />
                  <p className="font-medium">Pratinjau muncul di sini</p>
                  <p className="max-w-sm text-sm text-muted-foreground">
                    Data diperiksa dulu sebelum disimpan. Tidak ada yang masuk katalog sampai Anda menekan Impor.
                  </p>
                </CardContent>
              </Card>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <FilterChips
                    label="Saring status"
                    value={filter}
                    onChange={setFilter}
                    options={[
                      { value: "all", label: "Semua", count: rows.length },
                      { value: "create", label: "Baru", count: counts.create },
                      { value: "skip", label: "Dilewati", count: counts.skip },
                      { value: "error", label: "Bermasalah", count: counts.error },
                    ]}
                  />
                  <Button
                    disabled={checking || importing || !preview || counts.create === 0}
                    onClick={() => (counts.error > 0 ? setConfirmSkip(true) : void runImport())}
                  >
                    {importing
                      ? "Mengimpor..."
                      : checking
                        ? "Memeriksa..."
                        : counts.create === 0
                          ? "Tidak ada produk baru"
                          : `Impor ${counts.create.toLocaleString("id-ID")} produk`}
                  </Button>
                </div>

                {preview && (preview.new_categories.length > 0 || preview.new_units.length > 0) && (
                  <p className="rounded-xl border border-border bg-card px-4 py-3 text-sm text-muted-foreground">
                    Akan dibuat otomatis —{" "}
                    {[
                      preview.new_categories.length > 0 && `kategori: ${preview.new_categories.join(", ")}`,
                      preview.new_units.length > 0 && `satuan: ${preview.new_units.join(", ")}`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                )}
                {parsed.ignored.length > 0 && (
                  <p className="text-sm text-muted-foreground">
                    Kolom diabaikan: {parsed.ignored.join(", ")}.
                  </p>
                )}

                <div aria-busy={checking} className={cn("transition-opacity", checking && "opacity-60")}>
                  <DataTable
                    label="Pratinjau impor"
                    columns={columns}
                    rows={shown}
                    rowKey={(r) => String(r.line)}
                    rowLabel={(r) => `Baris ${r.line} ${r.name}`}
                    mobile={(r) => (
                      <span className="flex items-start justify-between gap-3">
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium">
                            {r.line}. {r.name}
                          </span>
                          {r.data && (
                            <span className="block text-xs text-muted-foreground">
                              {formatCurrency(r.data.price)}
                              {r.data.stock && ` · stok ${formatQuantity(r.data.stock)}`}
                            </span>
                          )}
                          <Messages row={r} />
                        </span>
                        <Badge variant={STATUS[r.status].variant}>{STATUS[r.status].label}</Badge>
                      </span>
                    )}
                    footer={
                      <>
                        <span>
                          {rows.length.toLocaleString("id-ID")} baris · {counts.create} baru · {counts.skip} dilewati ·{" "}
                          {counts.error} bermasalah
                        </span>
                        <button
                          type="button"
                          onClick={reset}
                          className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                        >
                          <RotateCcw aria-hidden className="h-3.5 w-3.5" /> Mulai ulang
                        </button>
                      </>
                    }
                  />
                </div>
              </>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmSkip}
        title={`Impor ${counts.create} produk saja?`}
        description={`${counts.error} baris bermasalah akan dilewati dan tidak disimpan. Perbaiki di file lalu impor ulang bila perlu — produk yang sudah masuk otomatis dilewati.`}
        confirmLabel="Impor"
        onConfirm={() => void runImport()}
        onClose={() => setConfirmSkip(false)}
      />
    </Page>
  );
}

function StatusCell({ row }: { row: PreviewRow }) {
  return (
    <span className="flex flex-col items-start gap-1">
      <Badge variant={STATUS[row.status].variant}>{STATUS[row.status].label}</Badge>
      <Messages row={row} />
    </span>
  );
}

function Messages({ row }: { row: PreviewRow }) {
  if (row.errors.length === 0 && row.warnings.length === 0) return null;
  return (
    <span className="block text-xs">
      {row.errors.map((m) => (
        <span key={m} className="block text-destructive">
          {m}
        </span>
      ))}
      {row.warnings.map((m) => (
        <span key={m} className="block text-warning">
          {m}
        </span>
      ))}
    </span>
  );
}
