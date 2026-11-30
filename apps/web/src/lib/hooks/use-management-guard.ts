"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getUser, type AuthUser } from "@/lib/auth";

export const MANAGEMENT_ROLES: ReadonlyArray<AuthUser["role"]> = ["owner", "admin", "manager"];

/**
 * Peran pemakai bila termasuk `allowed` (daftar harus konstan di luar komponen);
 * selain itu dikembalikan ke kasir. null = belum diketahui / sedang dialihkan.
 */
export function useRoleGuard(allowed: ReadonlyArray<AuthUser["role"]>): AuthUser["role"] | null {
  const router = useRouter();
  const [role, setRole] = useState<AuthUser["role"] | null>(null);

  useEffect(() => {
    const user = getUser();
    if (!user || !allowed.includes(user.role)) {
      router.replace("/transactions");
      return;
    }
    setRole(user.role);
  }, [router, allowed]);

  return role;
}

/** Halaman khusus manajemen: selain owner/admin/manager dikembalikan ke kasir. */
export function useManagementGuard(): boolean {
  return useRoleGuard(MANAGEMENT_ROLES) !== null;
}
