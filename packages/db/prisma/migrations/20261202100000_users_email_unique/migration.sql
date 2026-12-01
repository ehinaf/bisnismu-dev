-- Login mencari email tanpa business_id, jadi email akun aktif harus unik di
-- seluruh sistem tanpa membedakan huruf besar-kecil. Indeks ekspresi + parsial
-- tidak bisa ditulis di schema.prisma. Akun terhapus (deleted_at) tidak dihitung.
-- Bila gagal karena data ganda, cari dengan:
--   SELECT lower(email), count(*) FROM users WHERE deleted_at IS NULL GROUP BY 1 HAVING count(*) > 1;
CREATE UNIQUE INDEX "users_email_active_key" ON "users" (lower("email")) WHERE "deleted_at" IS NULL;
