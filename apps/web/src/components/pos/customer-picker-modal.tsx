"use client";

import { SkeletonRegion, SkeletonRows } from "@/components/ui/skeleton";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Check,
  Phone,
  Search,
  Star,
  UserPlus,
  UserX,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { initials } from "@/components/shell/sidebar";
import { apiClient, ApiError } from "@/lib/api-client";
import { phoneKey } from "@/lib/customers";
import { useCartStore } from "@/lib/stores/cart-store";
import { toast } from "@/lib/stores/toast-store";
import { cn } from "@/lib/utils";
import type { Customer } from "@/lib/types";

export type CustomerPickerMode = "pick" | "create";

// Teks pencarian yang berupa nomor (≥ 4 digit) dianggap nomor HP saat
// membuat pelanggan baru dari hasil cari kosong; selain itu dianggap nama.
function looksLikePhone(text: string): boolean {
  return /^[+\d][\d\s-]{3,}$/.test(text.trim());
}

/** Pemakaian di luar keranjang kasir (mis. form booking). */
export interface CustomerSelection {
  selected: { id: string; name: string } | null;
  onSelect: (customer: Customer | null) => void;
  /** Keterangan di formulir pelanggan baru. */
  createHint: string;
  /** Label tombol pelepas pelanggan terpilih. */
  clearLabel: string;
}

/**
 * Pilih pelanggan untuk transaksi, atau daftarkan pelanggan baru tanpa
 * meninggalkan layar kasir. `initialMode="create"` langsung membuka formulir.
 * Tanpa `selection`, pilihan masuk ke keranjang kasir.
 */
export function CustomerPickerModal({
  open,
  onClose,
  initialMode = "pick",
  selection,
}: {
  open: boolean;
  onClose: () => void;
  initialMode?: CustomerPickerMode;
  selection?: CustomerSelection;
}) {
  const cartCustomer = useCartStore((s) => s.customer);
  const setCartCustomer = useCartStore((s) => s.setCustomer);
  const customer = selection ? selection.selected : cartCustomer;
  const [mode, setMode] = useState<CustomerPickerMode>(initialMode);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  // Formulir pelanggan baru
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setMode(initialMode);
    setQuery("");
    setActive(0);
    setName("");
    setPhone("");
    setEmail("");
    setFormError(null);
    setError(null);
    setLoading(true);
    apiClient
      .get<Customer[]>("/customers")
      .then(setCustomers)
      .catch((err) =>
        setError(
          err instanceof ApiError ? err.message : "Gagal memuat pelanggan.",
        ),
      )
      .finally(() => setLoading(false));
  }, [open, initialMode]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const digits = q.replace(/\D/g, "");
    if (!q) return customers;
    return customers.filter(
      (c) =>
        (c.name ?? "").toLowerCase().includes(q) ||
        (digits.length > 0 &&
          (c.phone ?? "").replace(/\D/g, "").includes(digits)),
    );
  }, [customers, query]);

  useEffect(() => setActive(0), [query]);
  useEffect(() => {
    listRef.current
      ?.querySelector(`[data-index="${active}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [active]);

  function choose(c: Customer) {
    if (selection) return selection.onSelect(c);
    setCartCustomer({
      id: c.id,
      name: c.name ?? "Tanpa nama",
      loyalty_points: c.loyalty_points ?? 0,
      phone: c.phone,
    });
  }

  function pick(c: Customer) {
    choose(c);
    onClose();
  }

  function clear() {
    if (selection) selection.onSelect(null);
    else setCartCustomer(null);
    onClose();
  }

  function startCreate() {
    const q = query.trim();
    if (q) {
      if (looksLikePhone(q)) setPhone(q);
      else setName(q);
    }
    setFormError(null);
    setMode("create");
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setFormError("Nama pelanggan wajib diisi.");
      return;
    }
    const key = phoneKey(phone);
    if (key && customers.some((c) => phoneKey(c.phone) === key)) {
      setFormError(
        "Nomor HP ini sudah terdaftar — cari pelanggannya di daftar.",
      );
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      const created = await apiClient.post<Customer>("/customers", {
        name: name.trim(),
        phone: phone.trim() || undefined,
        email: email.trim() || undefined,
      });
      choose({ ...created, name: created.name ?? name.trim() });
      toast.success(`Pelanggan ${created.name ?? name.trim()} ditambahkan.`);
      onClose();
    } catch (err) {
      setFormError(
        err instanceof ApiError ? err.message : "Gagal menambah pelanggan.",
      );
    } finally {
      setSaving(false);
    }
  }

  function onSearchKey(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => Math.min(i + 1, filtered.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (filtered[active]) pick(filtered[active]);
      else if (!loading) startCreate();
    }
  }

  if (mode === "create") {
    return (
      <Modal
        open={open}
        onClose={onClose}
        title="Pelanggan baru"
        description={selection?.createHint ?? "Langsung dipilih untuk transaksi ini."}
      >
        <form className="flex flex-col gap-4" onSubmit={handleCreate}>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="new-customer-name">Nama</Label>
            <Input
              id="new-customer-name"
              autoFocus={!name}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="mis. Budi Santoso"
              maxLength={150}
              autoComplete="off"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="new-customer-phone">
              Nomor HP{" "}
              <span className="font-normal text-muted-foreground">
                (opsional)
              </span>
            </Label>
            <div className="relative">
              <Phone className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="new-customer-phone"
                autoFocus={!!name && !phone}
                type="tel"
                inputMode="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="08xx-xxxx-xxxx"
                maxLength={30}
                autoComplete="off"
                className="pl-9"
              />
            </div>
            <p className="text-xs text-muted-foreground">
              Untuk kirim struk via WhatsApp & mencari pelanggan dengan cepat.
            </p>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="new-customer-email">
              Email{" "}
              <span className="font-normal text-muted-foreground">
                (opsional)
              </span>
            </Label>
            <Input
              id="new-customer-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="nama@email.com"
              autoComplete="off"
            />
          </div>

          {formError && (
            <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {formError}
            </p>
          )}

          <div className="flex items-center justify-between gap-2 border-t border-border pt-4">
            {initialMode === "pick" || customers.length > 0 ? (
              <Button
                type="button"
                variant="ghost"
                onClick={() => setMode("pick")}
                className="-ml-2"
              >
                <ArrowLeft className="mr-1.5 h-4 w-4" />
                Daftar pelanggan
              </Button>
            ) : (
              <span />
            )}
            <Button type="submit" disabled={saving || !name.trim()}>
              <UserPlus className="mr-1.5 h-4 w-4" />
              {saving ? "Menyimpan..." : "Simpan & pilih"}
            </Button>
          </div>
        </form>
      </Modal>
    );
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Pilih pelanggan"
      description="Cari dengan nama atau nomor HP."
      bodyClassName="p-0"
    >
      <div className="flex flex-col">
        <div className="flex flex-col gap-2 border-b border-border p-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              autoFocus
              placeholder="Cari nama atau nomor HP..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={onSearchKey}
              aria-label="Cari pelanggan"
              className="h-11 rounded-xl pl-9"
            />
          </div>
          <button
            type="button"
            onClick={startCreate}
            className="flex h-11 items-center gap-3 rounded-xl border border-dashed border-primary/40 px-3 text-left text-sm font-medium text-primary transition-colors hover:bg-primary/5"
          >
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10">
              <UserPlus className="h-4 w-4" />
            </span>
            <span className="min-w-0 flex-1 truncate">
              {query.trim()
                ? `Tambah “${query.trim()}” sebagai pelanggan baru`
                : "Tambah pelanggan baru"}
            </span>
          </button>
        </div>

        {error && (
          <p className="m-4 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        )}

        <div
          ref={listRef}
          role="listbox"
          aria-label="Daftar pelanggan"
          className="flex max-h-80 flex-col gap-0.5 overflow-y-auto overscroll-contain p-2"
        >
          {loading ? (
            <SkeletonRegion label="Memuat pelanggan">
              <SkeletonRows rows={5} className="divide-y-0" />
            </SkeletonRegion>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center gap-1 px-4 py-8 text-center">
              <p className="text-sm font-medium">
                {customers.length === 0
                  ? "Belum ada pelanggan"
                  : "Tidak ada yang cocok"}
              </p>
              <p className="text-sm text-muted-foreground">
                Tekan Enter atau tombol di atas untuk menambah pelanggan baru.
              </p>
            </div>
          ) : (
            filtered.map((c, i) => {
              const selected = customer?.id === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  data-index={i}
                  onClick={() => pick(c)}
                  onMouseEnter={() => setActive(i)}
                  className={cn(
                    "flex items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors",
                    i === active && "bg-muted",
                    selected && "bg-primary/5",
                  )}
                >
                  <span
                    className={cn(
                      "flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
                      selected
                        ? "bg-primary text-primary-foreground"
                        : "bg-primary/10 text-primary",
                    )}
                  >
                    {initials(c.name ?? "?")}
                  </span>
                  <span className="min-w-0 flex-1 leading-tight">
                    <span
                      className={cn(
                        "block truncate text-sm font-medium",
                        selected && "text-primary",
                      )}
                    >
                      {c.name ?? "Tanpa nama"}
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                      {[
                        c.phone,
                        c.visit_count > 0
                          ? `${c.visit_count}× belanja`
                          : "Belum pernah belanja",
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </span>
                  {c.loyalty_points > 0 && (
                    <span className="flex shrink-0 items-center gap-1 rounded-full bg-warning/10 px-2 py-0.5 text-xs font-medium text-warning">
                      <Star className="h-3 w-3" />
                      {c.loyalty_points.toLocaleString("id-ID")}
                    </span>
                  )}
                  {selected && (
                    <Check className="h-4 w-4 shrink-0 text-primary" />
                  )}
                </button>
              );
            })
          )}
        </div>

        {customer && (
          <div className="border-t border-border p-3">
            <button
              type="button"
              onClick={clear}
              className="flex h-10 w-full items-center justify-center gap-2 rounded-xl text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <UserX className="h-4 w-4" />
              {selection?.clearLabel ?? `Jadikan pelanggan umum (lepas ${customer.name})`}
            </button>
          </div>
        )}
      </div>
    </Modal>
  );
}
