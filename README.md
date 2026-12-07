# BisnisMu — Sistem Bisnis Lengkap untuk UMKM

Aplikasi kasir universal untuk warung makan, toko kelontong, salon, laundry, dan berbagai jenis usaha lainnya.

## 📚 Dokumentasi

- [Product Requirement Document](docs/PRD_bisnismu.md)
- [Brand Guidelines](docs/BRAND_GUIDELINES_bisnismu.md)
- [Database Schema](docs/skema_database_bisnismu_v2.sql)
- [Panduan Startup Fase 0](docs/BISNISMU_START_HERE.md)

## 🏗️ Tech Stack

- Backend: NestJS + Prisma + PostgreSQL 16
- Frontend: Next.js 15 + TypeScript + Tailwind CSS
- Development: Claude Code + MCP servers
- Deploy: Docker Compose

## 🚀 Quick Start (development)

Butuh Node.js 22, pnpm, dan PostgreSQL 16 yang bisa diakses di `localhost:5432`.

```bash
pnpm install
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.local.example apps/web/.env.local
# buat packages/db/.env berisi DATABASE_URL yang sama dengan apps/api/.env
pnpm --filter @bisnismu/db run build   # generate Prisma client
pnpm db:migrate
pnpm db:seed                           # data awal
pnpm db:seed:demo                      # opsional: toko demo laundry, bengkel, sembako, pakaian, catering, kafe, toko komputer & servis
pnpm dev                               # web :3000, API :3001
```

## 🐳 Deploy (Docker Compose)

Satu VM (mis. di Proxmox) menjalankan semua layanan: PostgreSQL, migrasi, API, web, Caddy (satu pintu: web di `/`, API di `/api`), dan backup harian. HTTPS disediakan di depannya oleh **Cloudflare Tunnel** atau **Tailscale**.

> **Proxmox LXC + Portainer:** pakai stack image-jadi dari GHCR, lihat [deploy/portainer/README.md](deploy/portainer/README.md). Bagian di bawah ini untuk VM dengan `docker compose` + build lokal.

### Pertama kali

```bash
cp .env.example .env        # isi PUBLIC_URL, POSTGRES_PASSWORD, JWT_ACCESS_SECRET, BACKUP_DIR
docker compose up -d --build
```

- `migrate` menjalankan `prisma migrate deploy` sekali; `api` baru jalan setelah migrasi sukses.
- Buka `PUBLIC_URL`, lalu **segera** daftarkan usaha pertama lewat halaman **Daftar**. Dengan bawaan `REGISTRATION=first`, pendaftaran tertutup sendiri setelah usaha pertama ada; isi `open` bila memang ingin siapa saja bisa mendaftar, atau `closed` untuk menutup total (perubahan berlaku setelah `docker compose up -d`).
- Database tidak diekspos ke luar jaringan compose.

### Update versi

```bash
git pull
docker compose up -d --build   # migrasi baru otomatis diterapkan sebelum API jalan
```

### Lupa password pemilik

Password karyawan diganti pemilik atau admin di **Pengaturan → Pengguna & Izin**. Password pemilik hanya bisa dipulihkan dari server:

```bash
docker compose exec api node dist/cli/reset-password.js email@usaha.com
```

Perintah ini mencetak password sementara, mengeluarkan akun dari semua perangkat, dan mencatatnya di aktivitas sensitif. Setelah masuk, ganti lewat menu akun → **Ganti password**. Saat development (`pnpm dev` sudah jalan): `pnpm --filter @bisnismu/api reset-password email@usaha.com`.

### Akses dari luar

- **Cloudflare Tunnel:** isi `CLOUDFLARE_TUNNEL_TOKEN`, arahkan public hostname ke `http://caddy:80`, lalu `docker compose --profile tunnel up -d`.
- **Tailscale:** buka `http://<ip-tailscale-vm>:${HTTP_PORT}`, atau pakai Tailscale Serve untuk HTTPS.
- `TRUST_PROXY` (default `loopback,linklocal,uniquelocal`) membuat API membaca IP klien asli dari proxy, untuk pembatasan percobaan login dan log audit. Jangan dikosongkan di produksi.

### Backup & pemulihan

- **Otomatis:** `pg_dump` setiap hari pukul `BACKUP_TIME` ke `BACKUP_DIR`, disimpan `BACKUP_RETENTION_DAYS` hari. Arahkan `BACKUP_DIR` ke mount NAS supaya tidak ikut hilang bila VM rusak.
- **Manual:** `docker compose run --rm backup now`
- **Uji restore berkala:** `deploy/test-restore.sh` memulihkan backup terbaru ke database sementara, menampilkan jumlah baris tabel inti, lalu menghapusnya. Data produksi tidak disentuh.
- **Pulihkan produksi:** `deploy/restore.sh backups/bisnismu-YYYYmmdd-HHMMSS.dump`. Perintah ini menimpa data, menghentikan API selama proses, dan meminta konfirmasi.

---

**Open-source POS untuk UMKM Indonesia 🇮🇩**
