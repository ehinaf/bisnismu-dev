import Link from "next/link";
import { SearchX } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";

export default function NotFound() {
  return (
    <main className="flex min-h-screen items-center">
      <div className="mx-auto w-full max-w-md px-4 py-16">
        <EmptyState
          icon={SearchX}
          title="Halaman tidak ditemukan"
          description="Alamatnya mungkin salah ketik atau halamannya sudah dipindahkan."
          action={
            <Link href="/" className={buttonVariants({ size: "sm" })}>
              Ke beranda
            </Link>
          }
        />
      </div>
    </main>
  );
}
