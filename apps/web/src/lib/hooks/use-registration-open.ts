"use client";

import { useEffect, useState } from "react";
import { apiClient } from "@/lib/api-client";

/**
 * Apakah server ini menerima pendaftaran usaha baru. `undefined` = belum tahu,
 * `null` = gagal ditanyakan (server tetap menolak sendiri bila tertutup).
 */
export function useRegistrationOpen(): boolean | null | undefined {
  const [open, setOpen] = useState<boolean | null | undefined>(undefined);
  useEffect(() => {
    let active = true;
    apiClient
      .getPublic<{ open: boolean }>("/auth/registration")
      .then((res) => active && setOpen(res.open))
      .catch(() => active && setOpen(null));
    return () => {
      active = false;
    };
  }, []);
  return open;
}
