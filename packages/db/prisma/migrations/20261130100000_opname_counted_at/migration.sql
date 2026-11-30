-- AlterTable
ALTER TABLE "stock_opname_items" ADD COLUMN     "counted_at" TIMESTAMPTZ(6);

-- Backfill: baris yang punya selisih pasti pernah dihitung. Waktu aslinya tidak
-- tercatat, jadi dipakai waktu opname dibuat.
UPDATE "stock_opname_items" AS i
SET "counted_at" = o."created_at"
FROM "stock_opnames" AS o
WHERE o."id" = i."stock_opname_id" AND i."counted_qty" <> i."system_qty";

-- CreateIndex
CREATE INDEX "stock_movements_created_at_idx" ON "stock_movements"("created_at");
