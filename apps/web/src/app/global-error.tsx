"use client";

import { ErrorScreen } from "@/components/error-screen";
import "./globals.css";

// Menggantikan layout akar saat layout itu sendiri gagal, jadi <html> dibuat ulang.
export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <html lang="id">
      <body className="flex min-h-screen items-center bg-background text-foreground antialiased">
        <ErrorScreen reset={reset} />
      </body>
    </html>
  );
}
