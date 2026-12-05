-- Pesanan (pre-order) untuk catering / kue: open bill berjadwal + DP.
-- CreateEnum
CREATE TYPE "preorder_stage" AS ENUM ('pending', 'in_progress', 'ready');

-- AlterTable
ALTER TABLE "business_settings" ADD COLUMN     "enable_preorders" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "cash_drawer_movements" ADD COLUMN     "payment_id" UUID;

-- AlterTable
ALTER TABLE "payments" ADD COLUMN     "is_deposit" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "received_by" UUID;

-- AlterTable
ALTER TABLE "transactions" ADD COLUMN     "preorder_stage" "preorder_stage",
ADD COLUMN     "scheduled_at" TIMESTAMPTZ(6);

-- CreateIndex
CREATE INDEX "cash_drawer_movements_payment_id_idx" ON "cash_drawer_movements"("payment_id");

-- CreateIndex
CREATE INDEX "transactions_outlet_id_scheduled_at_idx" ON "transactions"("outlet_id", "scheduled_at");

-- AddForeignKey
ALTER TABLE "cash_drawer_movements" ADD CONSTRAINT "cash_drawer_movements_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_received_by_fkey" FOREIGN KEY ("received_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
