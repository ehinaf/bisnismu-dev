-- Soft delete pengeluaran (CLAUDE.md aturan #5): baris terhapus disaring dari daftar & laporan.
ALTER TABLE "expenses" ADD COLUMN "deleted_at" TIMESTAMPTZ(6);
