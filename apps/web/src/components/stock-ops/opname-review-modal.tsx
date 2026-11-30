"use client";

import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { formatQuantity } from "@/lib/stock";
import { opnameCounted, opnameDifference, opnameDifferences, opnameLineName } from "@/lib/stock-ops";
import { cn } from "@/lib/utils";
import type { StockOpname } from "@/lib/types";

/** Tinjauan selisih sebelum stok benar-benar diubah. */
export function OpnameReviewModal({
  opname,
  busy,
  error,
  onComplete,
  onClose,
}: {
  opname: StockOpname;
  busy: boolean;
  error: string | null;
  onComplete: () => void;
  onClose: () => void;
}) {
  const counted = opnameCounted(opname);
  const uncounted = opname.items.length - counted;
  const differences = opnameDifferences(opname);
  const less = differences.filter((l) => opnameDifference(l) < 0).length;

  const figures = [
    { label: "Dihitung", value: counted },
    { label: "Cocok", value: counted - differences.length },
    { label: "Kurang", value: less, tone: less ? "text-destructive" : undefined },
    { label: "Lebih", value: differences.length - less, tone: differences.length - less ? "text-success" : undefined },
  ];

  return (
    <Modal
      open
      onClose={onClose}
      title="Tinjau sebelum selesai"
      description={`${opname.opname_number} · ${opname.outlet.name}`}
      className="sm:max-w-2xl"
      bodyClassName="flex flex-col overflow-hidden p-0"
    >
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain p-5">
        <dl className="grid grid-cols-4 gap-2">
          {figures.map((f) => (
            <div key={f.label} className="rounded-xl bg-muted px-3 py-2">
              <dt className="text-xs text-muted-foreground">{f.label}</dt>
              <dd className={cn("text-xl font-semibold tabular-nums", f.tone)}>{f.value}</dd>
            </div>
          ))}
        </dl>

        {uncounted > 0 && (
          <p className="rounded-lg bg-warning/10 px-3 py-2 text-sm">
            {uncounted} barang belum dihitung. Stoknya tidak akan diubah.
          </p>
        )}

        {differences.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">Tidak ada selisih — stok tidak berubah.</p>
        ) : (
          <table className="w-full text-sm">
            <caption className="sr-only">Barang dengan selisih</caption>
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                <th scope="col" className="py-2 font-medium">
                  Barang
                </th>
                <th scope="col" className="py-2 pl-3 text-right font-medium">
                  Sistem
                </th>
                <th scope="col" className="py-2 pl-3 text-right font-medium">
                  Fisik
                </th>
                <th scope="col" className="py-2 pl-3 text-right font-medium">
                  Selisih
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {differences.map((line) => {
                const diff = opnameDifference(line);
                return (
                  <tr key={line.id}>
                    <td className="py-2">{opnameLineName(line)}</td>
                    <td className="py-2 pl-3 text-right tabular-nums text-muted-foreground">
                      {formatQuantity(line.system_qty)}
                    </td>
                    <td className="py-2 pl-3 text-right tabular-nums">{formatQuantity(line.counted_qty)}</td>
                    <td
                      className={cn(
                        "whitespace-nowrap py-2 pl-3 text-right font-semibold tabular-nums",
                        diff < 0 ? "text-destructive" : "text-success",
                      )}
                    >
                      {diff > 0 ? "+" : "−"}
                      {formatQuantity(Math.abs(diff))} {line.item.unit?.symbol}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      <footer className="flex shrink-0 flex-col gap-2 border-t border-border bg-muted/30 px-5 py-3">
        {error && (
          <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        )}
        <p className="text-xs text-muted-foreground">
          {counted === 0
            ? "Belum ada barang yang dihitung."
            : "Selisih diterapkan ke stok sekarang dan opname tidak bisa diubah lagi."}
        </p>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Kembali menghitung
          </Button>
          <Button disabled={busy || counted === 0} onClick={onComplete}>
            {busy
              ? "Memproses..."
              : differences.length
                ? `Sesuaikan ${differences.length} barang & selesaikan`
                : "Selesaikan opname"}
          </Button>
        </div>
      </footer>
    </Modal>
  );
}
