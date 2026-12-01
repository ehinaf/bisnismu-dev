"use client";

import { createContext, useContext, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { CardFooter } from "@/components/ui/card";

export type SectionId = "usaha" | "fitur" | "pajak" | "outlet" | "pengguna" | "pembayaran" | "loyalti" | "tampilan" | "aktivitas";

/** Bagian yang punya isian belum disimpan — dipakai penanda di menu & penjaga keluar halaman. */
export const UnsavedContext = createContext<(section: SectionId, dirty: boolean) => void>(() => {});

export function useReportDirty(section: SectionId, dirty: boolean) {
  const report = useContext(UnsavedContext);
  useEffect(() => {
    report(section, dirty);
    return () => report(section, false);
  }, [report, section, dirty]);
}

/** Bar simpan kartu formulir: status di kiri, Batalkan + Simpan di kanan. */
export function SaveBar({
  dirty,
  saving,
  onReset,
  saveLabel = "Simpan",
  disabled = false,
}: {
  dirty: boolean;
  saving: boolean;
  onReset: () => void;
  saveLabel?: string;
  /** Isian belum lengkap/valid walau berubah. */
  disabled?: boolean;
}) {
  return (
    <CardFooter className="justify-between">
      <p role="status" className="min-w-0 text-sm">
        {dirty ? (
          <span className="flex items-center gap-2 font-medium text-warning">
            <span aria-hidden className="h-2 w-2 shrink-0 rounded-full bg-warning" />
            Perubahan belum disimpan
          </span>
        ) : (
          <span className="text-muted-foreground">Semua perubahan tersimpan</span>
        )}
      </p>
      <div className="flex shrink-0 gap-2">
        {dirty && (
          <Button type="button" variant="ghost" disabled={saving} onClick={onReset}>
            Batalkan
          </Button>
        )}
        <Button type="submit" disabled={!dirty || saving || disabled}>
          {saving ? "Menyimpan..." : saveLabel}
        </Button>
      </div>
    </CardFooter>
  );
}
