-- Kas laci yang berasal dari pengeluaran "dibayar dari laci".
-- AlterTable
ALTER TABLE "cash_drawer_movements" ADD COLUMN     "expense_id" UUID;

-- CreateIndex
CREATE INDEX "cash_drawer_movements_expense_id_idx" ON "cash_drawer_movements"("expense_id");

-- AddForeignKey
ALTER TABLE "cash_drawer_movements" ADD CONSTRAINT "cash_drawer_movements_expense_id_fkey" FOREIGN KEY ("expense_id") REFERENCES "expenses"("id") ON DELETE SET NULL ON UPDATE CASCADE;

