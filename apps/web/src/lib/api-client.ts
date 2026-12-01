import { clearAuth, getToken, saveToken } from "./auth";
import { currentPath, loginHref } from "./auth-redirect";
import { markServerReachable } from "./stores/connection-store";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/** Status 0 = permintaan tidak sampai/tidak terjawab (internet putus, server mati). */
export const NETWORK_ERROR_STATUS = 0;
const NETWORK_MESSAGE = "Tidak ada koneksi ke server. Periksa internet, lalu coba lagi.";
const SERVER_DOWN_MESSAGE = "Server BisnisMu sedang tidak bisa dihubungi. Tunggu sebentar, lalu coba lagi.";
// Dari proxy (Caddy/Next) saat API mati atau sedang dimulai ulang.
const GATEWAY_STATUSES = new Set([502, 503, 504]);

/** Ada masalah jaringan/server (bukan penolakan aturan): aman dicoba lagi nanti. */
export const isConnectionError = (err: unknown) =>
  err instanceof ApiError && (err.status === NETWORK_ERROR_STATUS || GATEWAY_STATUSES.has(err.status));

/** fetch yang mencatat status koneksi; gagal jaringan → ApiError(0) berpesan jelas. */
async function send(url: string, init: RequestInit): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch (err) {
    // Dibatalkan sengaja (AbortController) bukan masalah koneksi.
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    markServerReachable(false);
    throw new ApiError(NETWORK_ERROR_STATUS, NETWORK_MESSAGE);
  }
  if (GATEWAY_STATUSES.has(res.status)) {
    markServerReachable(false);
    throw new ApiError(res.status, SERVER_DOWN_MESSAGE);
  }
  markServerReachable(true);
  return res;
}

interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  auth?: boolean; // default true — sertakan Authorization header
  _retried?: boolean; // internal: cegah loop refresh tak berujung
}

// Single-flight refresh: banyak request paralel yang 401 bersamaan hanya memicu
// satu panggilan /auth/refresh, lalu semuanya retry dengan token baru.
let refreshPromise: Promise<string | null> | null = null;

async function refreshAccessToken(): Promise<string | null> {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const res = await send(`${API_BASE_URL}/auth/refresh`, {
          method: "POST",
          credentials: "include", // kirim cookie refresh httpOnly
        });
        if (!res.ok) return null;
        const data = (await res.json()) as { accessToken?: string };
        if (!data.accessToken) return null;
        saveToken(data.accessToken);
        return data.accessToken;
      } catch (err) {
        // Server tak terjangkau ≠ sesi habis: teruskan galat koneksi supaya
        // pengguna tidak dikeluarkan hanya karena internet putus sesaat.
        if (isConnectionError(err)) throw err;
        return null;
      } finally {
        refreshPromise = null;
      }
    })();
  }
  return refreshPromise;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = "GET", body, auth = true, _retried = false } = options;

  // FormData (unggah berkas): browser yang mengisi Content-Type + boundary multipart.
  const isForm = typeof FormData !== "undefined" && body instanceof FormData;
  const headers: Record<string, string> = isForm ? {} : { "Content-Type": "application/json" };
  if (auth) {
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  const res = await send(`${API_BASE_URL}${path}`, {
    method,
    headers,
    body: isForm ? (body as FormData) : body ? JSON.stringify(body) : undefined,
    credentials: "include",
  });

  // Token access kedaluwarsa → coba refresh sekali lalu ulangi request.
  if (res.status === 401 && auth && !_retried) {
    const newToken = await refreshAccessToken();
    if (newToken) {
      return request<T>(path, { ...options, _retried: true });
    }
    // Refresh gagal → sesi benar-benar habis. Bersihkan & arahkan ke login.
    clearAuth();
    if (typeof window !== "undefined" && !window.location.pathname.startsWith("/login")) {
      // Beri tahu alasannya dan kembalikan ke halaman ini setelah masuk lagi.
      window.location.href = loginHref({ reason: "sesi", next: currentPath() });
    }
  }

  const text = await res.text();
  let data: { message?: string | string[] } | undefined;
  try {
    data = text ? JSON.parse(text) : undefined;
  } catch {
    // Halaman galat HTML/teks dari proxy, bukan JSON API.
    if (!res.ok) throw new ApiError(res.status, res.statusText || "Server mengembalikan galat.");
    throw new ApiError(res.status, "Jawaban server tidak bisa dibaca.");
  }

  if (!res.ok) {
    const message = Array.isArray(data?.message) ? data.message.join(", ") : (data?.message ?? res.statusText);
    throw new ApiError(res.status, message);
  }

  return data as T;
}

async function download(path: string, retried = false): Promise<Blob> {
  const token = getToken();
  const res = await send(`${API_BASE_URL}${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    credentials: "include",
  });
  if (res.status === 401 && !retried && (await refreshAccessToken())) return download(path, true);
  if (!res.ok) throw new ApiError(res.status, res.statusText);
  return res.blob();
}

/**
 * URL tampilan untuk berkas unggahan API (mis. foto produk "/uploads/...").
 * URL absolut / blob: / data: dikembalikan apa adanya.
 */
export function assetUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  return path.startsWith("/uploads/") ? `${API_BASE_URL}${path}` : path;
}

export const apiClient = {
  get: <T>(path: string) => request<T>(path, { method: "GET" }),
  // Endpoint tanpa login (mis. struk publik) — tanpa token & tanpa coba refresh.
  getPublic: <T>(path: string) => request<T>(path, { method: "GET", auth: false }),
  post: <T>(path: string, body?: unknown, opts?: Partial<RequestOptions>) =>
    request<T>(path, { method: "POST", body, ...opts }),
  patch: <T>(path: string, body?: unknown) => request<T>(path, { method: "PATCH", body }),
  put: <T>(path: string, body?: unknown) => request<T>(path, { method: "PUT", body }),
  delete: <T>(path: string) => request<T>(path, { method: "DELETE" }),
  upload: <T>(path: string, form: FormData) => request<T>(path, { method: "POST", body: form }),
  download,
  /** Cek server hidup (GET /health) tanpa login; juga memperbarui status koneksi. */
  ping: async (): Promise<boolean> => {
    try {
      const res = await send(`${API_BASE_URL}/health`, { cache: "no-store" });
      return res.ok;
    } catch {
      return false;
    }
  },
};
