"use client";

import Link from "next/link";
import { MessageCircle, Phone, Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { formatCurrency } from "@/lib/format";
import { addMoney } from "@/lib/money";
import { outstanding, PAYMENT_STATE, paymentState, PO_STATUS, shortDate } from "@/lib/purchases";
import { toWhatsAppNumber, whatsAppLink } from "@/lib/whatsapp";
import type { PurchaseOrder, Supplier } from "@/lib/types";

const OPEN_STATUSES = ["draft", "ordered", "partially_received"];

/** Ringkasan per supplier dari daftar PO yang sudah dimuat. */
export function supplierStats(supplier: Pick<Supplier, "id">, orders: PurchaseOrder[]) {
  const mine = orders.filter((o) => o.supplier?.id === supplier.id);
  const billed = mine.filter((o) => o.status !== "draft" && o.status !== "cancelled");
  const unpaid = billed.filter((o) => outstanding(o) > 0);
  return {
    orders: mine,
    count: mine.length,
    open: mine.filter((o) => OPEN_STATUSES.includes(o.status)).length,
    spent: addMoney(...billed.map((o) => o.total_amount)),
    debt: addMoney(...unpaid.map((o) => outstanding(o))),
    overdue: unpaid.filter((o) => paymentState(o) === "overdue").length,
    last: billed[0]?.ordered_at ?? billed[0]?.created_at ?? null,
  };
}

export function SupplierPanel({
  supplier,
  orders,
  onEdit,
  onDelete,
  onClose,
}: {
  supplier: Supplier;
  orders: PurchaseOrder[];
  onEdit: () => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const stats = supplierStats(supplier, orders);
  const phone = toWhatsAppNumber(supplier.phone);

  return (
    <Modal
      open
      onClose={onClose}
      title={supplier.name}
      description={supplier.contact_person || "Tanpa nama kontak"}
      className="sm:max-w-xl"
    >
      <div className="flex flex-col gap-5">
        <div className="flex flex-col gap-1 text-sm">
          {supplier.phone || supplier.email || supplier.address ? (
            <>
              {supplier.phone && <p>{supplier.phone}</p>}
              {supplier.email && <p className="text-muted-foreground">{supplier.email}</p>}
              {supplier.address && <p className="text-muted-foreground">{supplier.address}</p>}
            </>
          ) : (
            <p className="text-muted-foreground">Belum ada kontak. Tambahkan nomor WhatsApp supaya PO bisa dikirim langsung.</p>
          )}
          {supplier.phone && (
            <div className="mt-2 flex flex-wrap gap-2">
              {phone && (
                <a
                  href={whatsAppLink(`Halo ${supplier.contact_person || supplier.name}, `, supplier.phone)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                >
                  <MessageCircle className="h-4 w-4" /> WhatsApp
                </a>
              )}
              <a href={`tel:${supplier.phone}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
                <Phone className="h-4 w-4" /> Telepon
              </a>
            </div>
          )}
        </div>

        <dl className="grid grid-cols-3 gap-2 rounded-xl bg-muted/50 p-3 text-sm">
          <div>
            <dt className="text-xs text-muted-foreground">Total belanja</dt>
            <dd className="font-semibold tabular-nums">{formatCurrency(stats.spent)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Utang</dt>
            <dd className={stats.overdue ? "font-semibold tabular-nums text-destructive" : "font-semibold tabular-nums"}>
              {formatCurrency(stats.debt)}
            </dd>
            {stats.overdue > 0 && <dd className="text-xs text-destructive">{stats.overdue} lewat jatuh tempo</dd>}
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Pesanan terakhir</dt>
            <dd className="font-semibold">{stats.last ? shortDate(stats.last) : "—"}</dd>
          </div>
        </dl>

        <section aria-labelledby="supplier-po-title">
          <div className="flex items-center justify-between gap-2">
            <h3 id="supplier-po-title" className="text-sm font-semibold">
              Purchase order <span className="font-normal text-muted-foreground">({stats.count})</span>
            </h3>
            <Link href={`/purchases/new?supplier=${supplier.id}`} className={buttonVariants({ size: "sm" })}>
              <Plus className="h-4 w-4" /> PO baru
            </Link>
          </div>
          {stats.count === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">Belum ada PO ke supplier ini.</p>
          ) : (
            <ul className="mt-2 max-h-72 divide-y divide-border overflow-y-auto rounded-xl border border-border">
              {stats.orders.slice(0, 20).map((o) => {
                const pay = paymentState(o);
                return (
                  <li key={o.id}>
                    <Link
                      href={`/purchases/${o.id}`}
                      className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm hover:bg-muted/50"
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{o.po_number}</span>
                        <span className="block text-xs text-muted-foreground">
                          {shortDate(o.created_at)} · {o.outlet.name}
                        </span>
                      </span>
                      <span className="flex shrink-0 flex-col items-end gap-1">
                        <span className="font-semibold tabular-nums">{formatCurrency(o.total_amount)}</span>
                        <span className="flex gap-1">
                          <Badge variant={PO_STATUS[o.status].variant}>{PO_STATUS[o.status].label}</Badge>
                          {pay && pay !== "paid" && <Badge variant={PAYMENT_STATE[pay].variant}>{PAYMENT_STATE[pay].label}</Badge>}
                        </span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
          <div>
            <Button
              variant="ghost"
              className="text-destructive hover:bg-destructive/10 hover:text-destructive"
              disabled={stats.open > 0}
              onClick={onDelete}
            >
              Hapus supplier
            </Button>
            {stats.open > 0 && (
              <p className="px-4 text-xs text-muted-foreground">
                Masih ada {stats.open} PO berjalan — selesaikan atau batalkan dulu.
              </p>
            )}
          </div>
          <Button variant="outline" onClick={onEdit}>
            Ubah data supplier
          </Button>
        </div>
      </div>
    </Modal>
  );
}
