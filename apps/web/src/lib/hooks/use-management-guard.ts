"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getUser } from "@/lib/auth";

const MANAGEMENT_ROLES = ["owner", "admin", "manager"];

/** Halaman khusus manajemen: selain owner/admin/manager dikembalikan ke kasir. */
export function useManagementGuard(): boolean {
  const router = useRouter();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const user = getUser();
    if (!user || !MANAGEMENT_ROLES.includes(user.role)) {
      router.replace("/transactions");
      return;
    }
    setReady(true);
  }, [router]);

  return ready;
}
