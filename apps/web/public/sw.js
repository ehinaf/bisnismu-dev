/*
 * Service worker BisnisMu — sengaja sederhana & aman terhadap rilis baru:
 * - Halaman (navigasi): selalu dari jaringan; bila gagal → /offline.html.
 * - /_next/static/* (nama berkas ber-hash, tidak pernah berubah) & ikon: cache dulu.
 * - Foto produk /uploads/* (nama UUID, tidak pernah ditimpa): cache dulu, dibatasi.
 * - /api/* dan semua yang lain: tidak disentuh (data transaksi tidak pernah di-cache).
 * Naikkan VERSION untuk membuang cache lama.
 */
const VERSION = "v2"; // v2: logo baru (ikon lama di cache dibuang)
const SHELL = `bisnismu-shell-${VERSION}`;
const STATIC = `bisnismu-static-${VERSION}`;
const PHOTOS = `bisnismu-photos-${VERSION}`;
const MAX_PHOTOS = 300;
const PRECACHE = ["/offline.html", "/icons/icon-192.png", "/icons/icon-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  const keep = new Set([SHELL, STATIC, PHOTOS]);
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((n) => n.startsWith("bisnismu-") && !keep.has(n)).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

async function cacheFirst(request, cacheName, limit) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request);
  if (hit) return hit;
  const response = await fetch(request);
  if (response.ok && response.type === "basic") {
    await cache.put(request, response.clone());
    if (limit) {
      const keys = await cache.keys();
      for (const old of keys.slice(0, Math.max(0, keys.length - limit))) await cache.delete(old);
    }
  }
  return response;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(async () => (await caches.match("/offline.html")) || Response.error()),
    );
    return;
  }
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(cacheFirst(request, STATIC));
    return;
  }
  if (url.pathname.startsWith("/uploads/")) {
    event.respondWith(cacheFirst(request, PHOTOS, MAX_PHOTOS));
  }
});
