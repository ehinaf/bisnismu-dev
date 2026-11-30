"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Check, ChevronDown, ChevronRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Skeleton, SkeletonRegion } from "@/components/ui/skeleton";
import { apiClient } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import type { BusinessUser, CashDrawerSession, ItemDetail, Outlet, PaymentChannel } from "@/lib/types";

interface Step {
  id: string;
  title: string;
  hint: string;
  href: string;
  done: boolean;
  optional?: boolean;
}

async function loadSteps(): Promise<Step[]> {
  const [outlets, items, users, channels] = await Promise.all([
    apiClient.get<Outlet[]>("/tenant/outlets"),
    apiClient.get<ItemDetail[]>("/catalog/items"),
    apiClient.get<BusinessUser[]>("/tenant/users"),
    apiClient.get<PaymentChannel[]>("/tenant/payment-channels"),
  ]);
  const active = outlets.filter((o) => o.is_active);
  const histories = await Promise.all(
    active.map((o) => apiClient.get<CashDrawerSession[]>(`/cashdrawer/history?outlet_id=${o.id}`)),
  );
  const missingContact = active.filter((o) => !o.address?.trim() || !o.phone?.trim());
  return [
    {
      id: "outlet",
      title: "Isi alamat & telepon outlet",
      hint: missingContact.length
        ? `Belum lengkap: ${missingContact.map((o) => o.name).join(", ")}. Keduanya tampil di struk.`
        : "Tampil di struk pelanggan.",
      href: "/settings#outlet",
      done: active.length > 0 && missingContact.length === 0,
    },
    {
      id: "produk",
      title: "Tambahkan produk atau jasa",
      hint: items.length ? `${items.length} produk terdaftar.` : "Yang akan dijual di layar Kasir.",
      href: "/catalog",
      done: items.length > 0,
    },
    {
      id: "shift",
      title: "Buka shift pertama",
      hint: "Supaya uang tunai tercatat dan bisa dicocokkan saat tutup toko.",
      href: "/cashdrawer",
      done: histories.some((h) => h.length > 0),
    },
    {
      id: "kasir",
      title: "Buat akun untuk karyawan",
      hint: "Tiap orang punya akun & PIN sendiri, jadi transaksinya bisa ditelusuri.",
      href: "/settings#pengguna",
      done: users.some((u) => u.is_active && (u.role === "cashier" || u.role === "staff")),
      optional: true,
    },
    {
      id: "bayar",
      title: "Atur pembayaran non-tunai",
      hint: "QRIS, transfer, atau e-wallet beserta biayanya.",
      href: "/settings#pembayaran",
      done: channels.some((c) => c.is_active && c.channel_type !== "cash"),
      optional: true,
    },
  ];
}

/** "Mulai dari sini" untuk pemilik/admin — tercentang dari data usaha yang sebenarnya. */
export function SetupChecklist() {
  const [steps, setSteps] = useState<Step[] | null>(null);
  const [failed, setFailed] = useState(false);
  /** null = ikuti keadaan: terbuka selama langkah wajib belum selesai. */
  const [open, setOpen] = useState<boolean | null>(null);

  const load = useCallback(() => {
    loadSteps()
      .then(setSteps)
      .catch(() => setFailed(true));
  }, []);

  useEffect(load, [load]);

  // Daftar ini pelengkap: bila gagal dimuat, halaman Bantuan tetap utuh tanpanya.
  if (failed) return null;

  if (!steps) {
    return (
      <SkeletonRegion label="Memuat daftar persiapan">
        <Skeleton className="h-20 rounded-2xl" />
      </SkeletonRegion>
    );
  }

  const done = steps.filter((s) => s.done).length;
  const pending = steps.filter((s) => !s.done && !s.optional).length;
  const expanded = open ?? pending > 0;

  return (
    <section aria-labelledby="setup-title" className="rounded-2xl border border-border bg-card">
      <h2 id="setup-title">
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls="setup-steps"
          onClick={() => setOpen(!expanded)}
          className="flex w-full items-center gap-4 rounded-2xl p-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-5"
        >
          <span className="min-w-0 flex-1">
            <span className="block text-base font-semibold">
              {pending > 0 ? "Mulai dari sini" : "Persiapan dasar selesai"}
            </span>
            <span className="block text-sm font-normal text-muted-foreground">
              {done} dari {steps.length} langkah selesai
              {pending > 0 && ` · ${pending} langkah wajib lagi`}
            </span>
            <span aria-hidden className="mt-2 block h-1.5 max-w-xs overflow-hidden rounded-full bg-muted">
              <span
                className={cn("block h-full rounded-full", pending > 0 ? "bg-primary" : "bg-success")}
                style={{ width: `${(done / steps.length) * 100}%` }}
              />
            </span>
          </span>
          <ChevronDown
            aria-hidden
            className={cn("h-5 w-5 shrink-0 text-muted-foreground transition-transform", expanded && "rotate-180")}
          />
        </button>
      </h2>
      {expanded && (
        <ul id="setup-steps" className="divide-y divide-border border-t border-border">
          {steps.map((step) => (
            <li key={step.id}>
              <Link href={step.href} className="flex items-start gap-3 px-4 py-3 hover:bg-muted/40 sm:px-5">
                <span
                  aria-hidden
                  className={cn(
                    "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border",
                    step.done ? "border-success bg-success text-card" : "border-muted-foreground/40",
                  )}
                >
                  {step.done && <Check className="h-3 w-3" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2 text-sm font-medium">
                    <span className={cn(step.done && "text-muted-foreground")}>{step.title}</span>
                    <span className="sr-only">{step.done ? "(selesai)" : "(belum)"}</span>
                    {step.optional && !step.done && <Badge variant="muted">Opsional</Badge>}
                  </span>
                  <span className="block text-xs text-muted-foreground">{step.hint}</span>
                </span>
                <ChevronRight aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
