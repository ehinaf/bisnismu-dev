# Deploy BisnisMu ke Proxmox (LXC + Portainer)

Stack `deploy/portainer/docker-compose.yml` hanya **menarik image jadi** dari GHCR. Image dibangun GitHub Actions (workflow **Publish images**) setiap kali CI di `main` hijau, jadi LXC tidak perlu RAM besar untuk build Next.js. HTTPS dari luar lewat **Cloudflare Tunnel** yang berjalan di **LXC terpisah**. Token tunnel diatur di LXC itu, bukan di stack ini.

```
HP/tablet kasir ──https──▶ Cloudflare ──tunnel──▶ LXC cloudflared ──http──▶ LXC BisnisMu :8080 (caddy)
                                                                              ├─ /      → web:3000
                                                                              └─ /api/* → api:3001 ─▶ postgres
LAN (opsional) ──http://IP-LXC-BisnisMu:8080──────────────────────────────▶ caddy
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

## 3. Cloudflare Tunnel (LXC terpisah)

Di tunnel yang dijalankan LXC cloudflared, tambahkan **Public Hostname**:

- Subdomain `kasir`, domain milik Anda → hasilnya `https://kasir.domain-anda.id`. Domain ini menjadi `PUBLIC_URL`.
- Service: **HTTP**, URL: **`IP-LXC-BisnisMu:8080`** (port = `HTTP_PORT`).

Catat juga **IP LXC cloudflared**. Nilainya dipakai untuk `TRUSTED_PROXIES` di langkah 4. Caddy hanya mempercayai rentang privat (`10.x`, `172.16–31.x`, `192.168.x`). Bila LAN Anda memakai rentang lain, misalnya `11.11.11.x`, IP tunnel harus didaftarkan. Tanpa itu semua kasir terlihat datang dari satu IP, dan pembatasan percobaan login bisa mengunci semuanya sekaligus.

Tips: beri IP statis untuk kedua LXC (atau reservasi DHCP), supaya tujuan tunnel dan `TRUSTED_PROXIES` tidak berubah.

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
   - `TRUSTED_PROXIES`: IP LXC cloudflared (langkah 3)
   - `BACKUP_DIR`: path di LXC (bawaan `/opt/bisnismu/backups`)
   - `IMAGE_REGISTRY`: ganti hanya bila image ada di akun lain
4. **Deploy the stack**.

Simpan nilai `POSTGRES_PASSWORD` & `JWT_ACCESS_SECRET` di password manager. Tanpa itu, backup tetap bisa dipulihkan, tapi semua sesi login akan putus.

## 5. Setelah deploy pertama

1. Portainer → **Containers** → `bisnismu-migrate-1` → Logs: harus berakhir dengan *All migrations have been successfully applied* (status *exited 0* itu normal).
2. Dari LAN, `http://IP-LXC-BisnisMu:8080` harus menampilkan halaman masuk. Setelah itu cek domain Cloudflare.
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

## Stack demo (domain kedua berisi data dummy)

Untuk calon pengguna yang ingin mencoba tanpa mendaftar. Image-nya sama dengan produksi dan bisa berjalan di LXC yang sama (butuh ±1 GB RAM tambahan). Data demo **direset setiap hari**, jadi tanggal transaksi selalu "baru" dan perubahan dari pengunjung hilang.

1. **Cloudflare Tunnel**: tambah Public Hostname, misalnya `demo.domain-anda.id` → **HTTP** `IP-LXC-BisnisMu:8081`.
2. **Portainer** → **Add stack** → nama **`bisnismu-demo`** → Repository, Compose path **`deploy/portainer/docker-compose.demo.yml`**.
3. Variabel: tempel [`stack.env.demo.example`](stack.env.demo.example), lalu isi `PUBLIC_URL`, `TRUSTED_PROXIES`, serta `POSTGRES_PASSWORD` dan `JWT_ACCESS_SECRET` **baru** (jangan sama dengan produksi).
4. **Deploy the stack**. Log `bisnismu-demo-migrate-1` harus berakhir dengan `[demo] ... data demo siap`.

Akun demo (password tercantum di repo, memang untuk dibagikan):

| Toko | Pemilik | Kasir |
| --- | --- | --- |
| Warung Makan Sederhana (F&B) | `owner@bisnismu.test` / `Owner123!` | `cashier@bisnismu.test` / `Cashier123!` |
| Bersih Kilat Laundry (jasa) | `owner@bersihkilat.test` / `Owner123!` | `kasir1@bersihkilat.test` / `Cashier123!` |
| Maju Jaya Motor (bengkel) | `owner@majujayamotor.test` / `Owner123!` | `kasir1@majujayamotor.test` / `Cashier123!` |
| Toko Sembako Sumber Rezeki (sembako/grosir) | `owner@sumberrezeki.test` / `Owner123!` | `kasir1@sumberrezeki.test` / `Cashier123!` |
| Anggun Busana (toko pakaian) | `owner@anggunbusana.test` / `Owner123!` | `kasir1@anggunbusana.test` / `Cashier123!` |
| Dapur Bu Sari Catering (catering, pesanan/pre-order) | `owner@dapurbusari.test` / `Owner123!` | `kasir1@dapurbusari.test` / `Cashier123!` |
| Kopi Senja Coffee & Eatery (kafe, meja & open bill, 2 outlet) | `owner@kopisenja.test` / `Owner123!` | `kasir1@kopisenja.test` / `Cashier123!` |
| Nusa Komputer & Service Center (toko komputer + servis, faktur instansi, 2 outlet) | `owner@nusakomputer.test` / `Owner123!` | `kasir1@nusakomputer.test` / `Cashier123!` |

- Jam reset diatur lewat `DEMO_RESET_TIME` (bawaan `03:00`). Untuk reset manual: `docker exec bisnismu-demo-demo-reset-1 sh scripts/demo-db.sh reset`
- Reset menghapus **seluruh** database dan foto stack demo. Skrip hanya mau jalan kalau `DEMO_MODE=1`, dan variabel itu hanya ada di compose demo.
- Update versi: sama seperti produksi (**Pull and redeploy** stack `bisnismu-demo`).

## Catatan

- Port `8080` wajib terbuka di LAN karena menjadi tujuan tunnel. Lewat `http://IP-LXC:8080` langsung, PWA dan printer Bluetooth tidak jalan karena butuh HTTPS. Kasir selalu memakai domain Cloudflare.
- Untuk membatasi port `8080` hanya ke LXC tunnel, pasang firewall Proxmox di LXC BisnisMu: izinkan `8080` dari IP LXC cloudflared saja.
- Database tidak punya port publik, hanya bisa diakses container di stack.
- Mengubah `REGISTRATION` atau variabel lain: edit variabel stack → **Update the stack**.
