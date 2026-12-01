# Deploy BisnisMu ke Proxmox (LXC + Portainer)

Stack `deploy/portainer/docker-compose.yml` hanya **menarik image jadi** dari GHCR. Image dibangun GitHub Actions (workflow **Publish images**) setiap kali CI di `main` hijau, jadi LXC tidak perlu RAM besar untuk build Next.js. HTTPS dari luar lewat **Cloudflare Tunnel**.

```
HP/tablet kasir ──https──▶ Cloudflare ──tunnel──▶ cloudflared ─▶ caddy:80 ─┬─ /      → web:3000
                                                                           └─ /api/* → api:3001 ─▶ postgres
LAN (opsional) ──http://IP-LXC:8080──────────────────────────────▶ caddy:80
```

## 1. Prasyarat LXC

- Docker + Portainer sudah jalan (artinya fitur `nesting=1,keyctl=1` sudah aktif).
- Minimal **2 vCPU, 2 GB RAM, 20 GB disk**. Image tidak dibangun di LXC, jadi 2 GB cukup.
- **Disk backup terpisah (disarankan).** Di host Proxmox, pasang folder NAS/disk lain sebagai mount point LXC:

  ```bash
  pct set <CTID> -mp0 /mnt/nas/bisnismu-backup,mp=/opt/bisnismu/backups
  ```

  Untuk LXC *unprivileged*, root di dalam container dipetakan ke uid `100000` di host, jadi folder di host harus bisa ditulis uid tersebut (`chown 100000:100000 /mnt/nas/bisnismu-backup`).

## 2. Image di GHCR

1. Merge ke `main`. Tunggu workflow **CI** hijau, lalu **Publish images** juga hijau (bisa dijalankan manual lewat tab Actions → Publish images → Run workflow).
2. Lima package akan muncul di GitHub (profil → **Packages**): `bisnismu-api`, `bisnismu-migrate`, `bisnismu-web`, `bisnismu-caddy`, `bisnismu-backup`.
3. Package baru berstatus **private**. Pilih salah satu:
   - **Jadikan public** (paling mudah; image tidak berisi rahasia, semua rahasia lewat variabel stack): buka tiap package → **Package settings** → **Change visibility** → Public.
   - **Tetap private**: buat GitHub token (classic) dengan scope `read:packages`, lalu di Portainer → **Registries** → **Add registry** → *Custom registry*: URL `ghcr.io`, username GitHub, password = token.

## 3. Cloudflare Tunnel

1. Cloudflare dashboard → **Zero Trust** → **Networks** → **Tunnels** → **Create a tunnel** → *Cloudflared* → beri nama (mis. `bisnismu`).
2. Di langkah instalasi pilih **Docker**, salin token panjang setelah `--token` (diawali `eyJ…`). Ini nilai `CLOUDFLARE_TUNNEL_TOKEN`. Tidak perlu menjalankan perintahnya, karena container `cloudflared` sudah ada di stack.
3. Tab **Public Hostname** → Add:
   - Subdomain `kasir`, domain milik Anda → hasilnya `https://kasir.domain-anda.id`
   - Service: **HTTP**, URL: **`caddy:80`**
4. Domain tersebut adalah `PUBLIC_URL`.

## 4. Buat stack di Portainer

1. **Stacks** → **Add stack** → nama **`bisnismu`** (nama ini menentukan nama container: `bisnismu-api-1`, dst.).
2. Build method **Repository**:
   - Repository URL: `https://github.com/ehinaf/bisnismu-dev`
   - Repository reference: `refs/heads/main`
   - Compose path: `deploy/portainer/docker-compose.yml`

   (Bisa juga pilih **Web editor** dan tempel isi file compose tersebut.)
3. **Environment variables** → **Advanced mode** → tempel isi [`stack.env.example`](stack.env.example), lalu isi:
   - `PUBLIC_URL`: domain dari langkah 3 (tanpa `/` di akhir)
   - `POSTGRES_PASSWORD`: `openssl rand -hex 32`
   - `JWT_ACCESS_SECRET`: `openssl rand -base64 48`
   - `CLOUDFLARE_TUNNEL_TOKEN`: token dari langkah 3
   - `BACKUP_DIR`: path di LXC (bawaan `/opt/bisnismu/backups`)
   - `IMAGE_REGISTRY`: ganti hanya bila image ada di akun lain
4. **Deploy the stack**.

Simpan nilai `POSTGRES_PASSWORD` & `JWT_ACCESS_SECRET` di password manager. Tanpa itu, backup tetap bisa dipulihkan, tapi semua sesi login akan putus.

## 5. Setelah deploy pertama

1. Portainer → **Containers** → `bisnismu-migrate-1` → Logs: harus berakhir dengan *All migrations have been successfully applied* (status *exited 0* itu normal).
2. `bisnismu-cloudflared-1` → Logs: ada *Registered tunnel connection*.
3. Buka `PUBLIC_URL` dan **segera** daftarkan usaha pertama lewat **Daftar**. Dengan `REGISTRATION=first`, pendaftaran tertutup sendiri setelah itu.
4. Checklist pilot:
   - [ ] Pasang PWA dari Chrome HP/tablet lewat `PUBLIC_URL` (HTTPS, bukan IP LAN)
   - [ ] Uji cetak struk ke printer thermal Bluetooth sungguhan (menu akun → Printer struk)
   - [ ] Jalankan backup manual (lihat di bawah), pastikan file muncul di `BACKUP_DIR`
   - [ ] Uji restore sekali

## Update versi

1. Push/merge ke `main` → tunggu **CI** lalu **Publish images** hijau.
2. Portainer → Stacks → `bisnismu` → **Pull and redeploy** (aktifkan *Re-pull image*) → Update.
   `migrate` otomatis menerapkan migrasi baru sebelum `api` jalan.

**Rollback:** setiap build juga diberi tag `sha-<7 huruf commit>`. Ubah `IMAGE_TAG=sha-xxxxxxx` di variabel stack → Update the stack. Rollback ke versi lama setelah ada migrasi baru tidak membatalkan migrasinya. Pulihkan backup bila skema harus kembali.

## Operasional (konsol LXC)

Masuk ke konsol LXC (`pct enter <CTID>` dari host Proxmox, atau Console di Portainer/Proxmox). Contoh di bawah memakai nilai bawaan (user/db `bisnismu`, `BACKUP_DIR=/opt/bisnismu/backups`).

**Backup manual**

```bash
docker exec bisnismu-backup-1 /bin/sh /backup.sh now
ls -lh /opt/bisnismu/backups
```

**Uji restore** (ke database sementara, data produksi tidak disentuh)

```bash
f=$(ls -1t /opt/bisnismu/backups/bisnismu-*.dump | head -1)
docker exec bisnismu-postgres-1 psql -U bisnismu -d postgres -c "CREATE DATABASE restore_test"
docker exec -i bisnismu-postgres-1 pg_restore --no-owner --exit-on-error -U bisnismu -d restore_test < "$f"
docker exec bisnismu-postgres-1 psql -U bisnismu -d restore_test -c "SELECT count(*) AS transaksi FROM transactions"
docker exec bisnismu-postgres-1 psql -U bisnismu -d postgres -c "DROP DATABASE restore_test"
```

**Pulihkan produksi** (MENIMPA data sekarang)

```bash
docker stop bisnismu-api-1
docker exec -i bisnismu-postgres-1 pg_restore --clean --if-exists --no-owner -U bisnismu -d bisnismu \
  < /opt/bisnismu/backups/bisnismu-YYYYmmdd-HHMMSS.dump
# foto produk & nota (opsional)
docker run --rm -v bisnismu_uploads:/u -v /opt/bisnismu/backups:/b:ro alpine \
  tar -xzf /b/bisnismu-foto-YYYYmmdd-HHMMSS.tar.gz -C /u
docker start bisnismu-api-1
```

**Lupa password pemilik**

```bash
docker exec bisnismu-api-1 node dist/cli/reset-password.js email@usaha.com
```

## Catatan

- Akses `http://IP-LXC:8080` hanya untuk cek cepat di LAN. Di alamat itu PWA dan printer Bluetooth tidak jalan karena butuh HTTPS. Untuk menutupnya, hapus blok `ports` di service `caddy`.
- Database tidak punya port publik, hanya bisa diakses container di stack.
- Mengubah `REGISTRATION` atau variabel lain: edit variabel stack → **Update the stack**.
