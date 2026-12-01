-- Pembatalan cicilan kasbon (soft delete + alasan) dan tautan ke kas masuk laci
-- supaya kasnya bisa dikembalikan saat dibatalkan.
ALTER TABLE "receivable_payments"
  ADD COLUMN "paid_to_drawer" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "deleted_at" TIMESTAMPTZ(6),
  ADD COLUMN "cancel_reason" VARCHAR(255);

ALTER TABLE "cash_drawer_movements" ADD COLUMN "receivable_payment_id" UUID;

CREATE INDEX "receivable_payments_receivable_id_idx" ON "receivable_payments"("receivable_id");
CREATE INDEX "cash_drawer_movements_receivable_payment_id_idx" ON "cash_drawer_movements"("receivable_payment_id");

ALTER TABLE "cash_drawer_movements" ADD CONSTRAINT "cash_drawer_movements_receivable_payment_id_fkey"
  FOREIGN KEY ("receivable_payment_id") REFERENCES "receivable_payments"("id") ON DELETE SET NULL ON UPDATE CASCADE;
