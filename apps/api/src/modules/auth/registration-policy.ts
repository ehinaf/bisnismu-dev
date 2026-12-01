/**
 * Siapa yang boleh mendaftarkan usaha baru (env `REGISTRATION`):
 * - `open`   — siapa saja (bawaan development, atau bila sengaja dijual sebagai layanan).
 * - `first`  — hanya selama server belum punya usaha (bawaan produksi): pemasang
 *              mendaftar sekali, setelah itu pintu tertutup sendiri.
 * - `closed` — tidak seorang pun.
 */
export const REGISTRATION_MODES = ["open", "first", "closed"] as const;
export type RegistrationMode = (typeof REGISTRATION_MODES)[number];

export const REGISTRATION_CLOSED_MESSAGE =
  "Pendaftaran usaha baru ditutup di server ini. Minta akun kepada pemilik usaha.";

export function parseRegistrationMode(value: string | undefined, nodeEnv: string | undefined): RegistrationMode {
  const mode = value?.trim().toLowerCase();
  if (!mode) return nodeEnv === "production" ? "first" : "open";
  if ((REGISTRATION_MODES as readonly string[]).includes(mode)) return mode as RegistrationMode;
  // Salah ketik tidak boleh diam-diam membuka (atau menutup) pendaftaran.
  throw new Error(`REGISTRATION harus salah satu dari ${REGISTRATION_MODES.join(", ")} — bukan "${value}"`);
}
