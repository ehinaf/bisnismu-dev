"use client";

import { ErrorScreen } from "@/components/error-screen";

export default function RootError({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="flex min-h-screen items-center">
      <ErrorScreen reset={reset} />
    </main>
  );
}
