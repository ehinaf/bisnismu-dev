"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut, ShoppingCart, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { getUser } from "@/lib/auth";
import { logout } from "@/lib/session";
import { useCashdrawer } from "@/lib/hooks/use-cashdrawer";
import { useCartStore } from "@/lib/stores/cart-store";
import { formatQuantity } from "@/lib/stock";
import { initials, ROLE_LABELS } from "@/components/shell/sidebar";
import { loginHref } from "@/lib/auth-redirect";

/**
 * Konfirmasi keluar (dipakai sidebar & menu akun di topbar). Mengingatkan hal
 * yang bisa terlewat: shift/laci yang masih terbuka dan keranjang yang berisi
 * — keranjang dikosongkan saat keluar supaya tidak terbawa ke kasir berikutnya.
 */
export function LogoutDialog({
  open,
  onClose,
  onCloseShift,
}: {
  open: boolean;
  onClose: () => void;
  /** Diisi bila pemanggil bisa membuka dialog Tutup Shift. */
  onCloseShift?: () => void;
}) {
  const router = useRouter();
  const user = getUser();
  const { session } = useCashdrawer();
  const items = useCartStore((s) => s.items);
  const clearAll = useCartStore((s) => s.clearAll);
  const [busy, setBusy] = useState(false);

  const shiftOpen = session?.status === "open";
  const cartCount = items.reduce((n, i) => n + i.quantity, 0);

  async function handleLogout() {
    setBusy(true);
    try {
      await logout();
      clearAll();
      router.replace(loginHref({ reason: "keluar" }));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Keluar dari BisnisMu?"
      description="Perangkat ini kembali ke layar masuk."
    >
      <div className="flex flex-col gap-4">
        {user && (
          <div className="flex items-center gap-3 rounded-xl bg-muted/60 p-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/15 text-sm font-semibold text-primary">
              {initials(user.name)}
            </span>
            <div className="min-w-0 leading-tight">
              <p className="truncate text-sm font-semibold">{user.name}</p>
              <p className="mt-0.5 truncate text-xs text-muted-foreground">
                {ROLE_LABELS[user.role] ?? user.role}
                {user.email ? ` · ${user.email}` : ""}
              </p>
            </div>
          </div>
        )}

        {(shiftOpen || cartCount > 0) && (
          <ul className="flex flex-col gap-2">
            {shiftOpen && (
              <li className="flex items-start gap-3 rounded-xl border border-warning/25 bg-warning/10 px-3 py-2.5 text-sm">
                <Wallet className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-warning">
                    Shift masih berjalan
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Keluar tidak menutup shift. Tutup shift dulu bila pergantian
                    kasir, supaya kas laci tercatat.
                  </p>
                  {onCloseShift && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onCloseShift();
                      }}
                      className="mt-1.5 text-xs font-semibold text-primary underline-offset-2 hover:underline"
                    >
                      Tutup shift sekarang
                    </button>
                  )}
                </div>
              </li>
            )}
            {cartCount > 0 && (
              <li className="flex items-start gap-3 rounded-xl border border-border bg-card px-3 py-2.5 text-sm">
                <ShoppingCart className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">
                    Keranjang berisi {formatQuantity(cartCount)} barang
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Akan dikosongkan. Gunakan Hold Order bila ingin
                    melanjutkannya nanti.
                  </p>
                </div>
              </li>
            )}
          </ul>
        )}

        <div className="flex justify-end gap-2 border-t border-border pt-4">
          <Button variant="outline" autoFocus onClick={onClose}>
            Batal
          </Button>
          <Button variant="destructive" disabled={busy} onClick={handleLogout}>
            <LogOut className="mr-1.5 h-4 w-4" />
            {busy ? "Keluar..." : "Keluar"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
