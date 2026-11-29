import { resolve } from "node:path";

/** Folder berkas unggahan (foto produk). Di Docker dipasang sebagai volume. */
export function uploadDir(): string {
  return resolve(process.env.UPLOAD_DIR ?? "uploads");
}

/** Prefix URL publik berkas unggahan; disajikan statis oleh main.ts. */
export const UPLOAD_URL_PREFIX = "/uploads/";
