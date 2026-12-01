-- Warna tema aplikasi per usaha; usaha lama tetap biru.
ALTER TABLE "business_settings" ADD COLUMN "theme_color" VARCHAR(20) NOT NULL DEFAULT 'blue';
