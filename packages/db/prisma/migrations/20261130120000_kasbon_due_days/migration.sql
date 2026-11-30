-- Jatuh tempo bawaan kasbon (hari sejak tanggal kasbon dibuat; 0 = tanpa jatuh tempo).
-- Piutang yang sudah ada tidak diubah.
ALTER TABLE "business_settings" ADD COLUMN "kasbon_due_days" INTEGER NOT NULL DEFAULT 14;
