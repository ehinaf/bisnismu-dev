-- Pembayaran komisi dicatat sebagai pengeluaran; entri terbayar menunjuk ke sana.
-- AlterTable
ALTER TABLE "commission_entries" ADD COLUMN     "payout_expense_id" UUID;

-- CreateIndex
CREATE INDEX "commission_entries_payout_expense_id_idx" ON "commission_entries"("payout_expense_id");

-- AddForeignKey
ALTER TABLE "commission_entries" ADD CONSTRAINT "commission_entries_payout_expense_id_fkey" FOREIGN KEY ("payout_expense_id") REFERENCES "expenses"("id") ON DELETE SET NULL ON UPDATE CASCADE;
