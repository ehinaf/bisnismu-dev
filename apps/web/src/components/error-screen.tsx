"use client";

import { TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";

// Isi bersama error.tsx: pesan asli error tidak ditampilkan ke pengguna.
export function ErrorScreen({ reset }: { reset: () => void }) {
  return (
    <div role="alert" className="mx-auto w-full max-w-md px-4 py-16">
      <EmptyState
        icon={TriangleAlert}
        title="Halaman ini gagal ditampilkan"
        description="Coba muat ulang. Bila masih gagal, buka lagi beberapa saat lagi."
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Button size="sm" onClick={reset}>
              Coba lagi
            </Button>
            {/* Navigasi penuh (bukan Link) supaya state yang rusak ikut dibuang. */}
            <Button size="sm" variant="outline" onClick={() => window.location.assign("/")}>
              Ke beranda
            </Button>
          </div>
        }
      />
    </div>
  );
}
