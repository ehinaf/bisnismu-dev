-- AlterTable
ALTER TABLE "stock_movements" ADD COLUMN     "client_ref" UUID;

-- CreateIndex
CREATE UNIQUE INDEX "stock_movements_inventory_id_client_ref_key" ON "stock_movements"("inventory_id", "client_ref");
