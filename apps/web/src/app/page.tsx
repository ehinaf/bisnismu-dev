"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { getToken, getUser } from "@/lib/auth";
import { homeFor } from "@/lib/auth-redirect";

export default function HomePage() {
  const router = useRouter();

  useEffect(() => {
    router.replace(getToken() ? homeFor(getUser()?.role) : "/login");
  }, [router]);

  return null;
}
