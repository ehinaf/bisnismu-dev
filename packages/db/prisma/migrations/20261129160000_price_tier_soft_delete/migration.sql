-- Tingkat harga grosir yang salah harus bisa dihapus (soft delete).
ALTER TABLE "price_tiers" ADD COLUMN "deleted_at" TIMESTAMPTZ(6);
