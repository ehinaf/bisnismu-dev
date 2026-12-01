// Alamat masuk & kembali setelah masuk. `next` hanya boleh jalur di aplikasi ini
// (diawali satu "/"), supaya tautan masuk tidak bisa dipakai mengalihkan ke situs lain.

const HOME = "/transactions";
const OWNER_HOME = "/dashboard";
const LAST_EMAIL_KEY = "bisnismu-last-email";

export function safeNext(value: string | null | undefined): string | null {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return null;
  if (value.startsWith("/login") || value.startsWith("/register")) return null;
  return value;
}

/** Halaman awal sesudah masuk: manajemen ke Dashboard, kasir & staf ke layar Kasir. */
export function homeFor(role: string | null | undefined): string {
  return role === "owner" || role === "admin" || role === "manager" ? OWNER_HOME : HOME;
}

/** /login?… dengan alasan (sesi habis / baru keluar) dan halaman tujuan setelah masuk. */
export function loginHref(options: { reason?: "sesi" | "keluar"; next?: string; email?: string } = {}): string {
  const params = new URLSearchParams();
  if (options.reason) params.set("alasan", options.reason);
  // "/" hanya mengalihkan ke halaman awal — tidak perlu disimpan.
  if (options.next && options.next !== "/" && safeNext(options.next)) params.set("next", options.next);
  if (options.email) params.set("email", options.email);
  const query = params.toString();
  return query ? `/login?${query}` : "/login";
}

/** Halaman saat ini (jalur + query) untuk dikembalikan setelah masuk lagi. */
export function currentPath(): string {
  if (typeof window === "undefined") return "/";
  return window.location.pathname + window.location.search;
}

/** Email terakhir yang berhasil masuk di perangkat ini — bukan rahasia, hanya kemudahan. */
export function getLastEmail(): string {
  try {
    return localStorage.getItem(LAST_EMAIL_KEY) ?? "";
  } catch {
    return "";
  }
}

export function setLastEmail(email: string) {
  try {
    localStorage.setItem(LAST_EMAIL_KEY, email.trim().toLowerCase());
  } catch {
    // diabaikan
  }
}

export function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim());
}
