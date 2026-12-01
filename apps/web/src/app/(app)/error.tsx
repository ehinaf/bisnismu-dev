"use client";

import { ErrorScreen } from "@/components/error-screen";

// Di dalam layout aplikasi: sidebar & topbar tetap bisa dipakai.
export default function AppError({ reset }: { error: Error; reset: () => void }) {
  return <ErrorScreen reset={reset} />;
}
