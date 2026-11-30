-- Pembayaran ke supplier (utang dagang), catatan PO, dan waktu PO dipesan.

-- AlterTable
ALTER TABLE "purchase_orders" ADD COLUMN     "notes" VARCHAR(500),
ADD COLUMN     "ordered_at" TIMESTAMPTZ(6);

-- AlterTable
ALTER TABLE "cash_drawer_movements" ADD COLUMN     "purchase_payment_id" UUID;

-- CreateTable
CREATE TABLE "purchase_order_payments" (
    "id" UUID NOT NULL,
    "business_id" UUID NOT NULL,
    "purchase_order_id" UUID NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "method" VARCHAR(20) NOT NULL,
    "paid_from_drawer" BOOLEAN NOT NULL DEFAULT false,
    "notes" VARCHAR(255),
    "paid_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(6),
    "cancel_reason" VARCHAR(255),

    CONSTRAINT "purchase_order_payments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "purchase_order_payments_purchase_order_id_idx" ON "purchase_order_payments"("purchase_order_id");

-- CreateIndex
CREATE INDEX "purchase_order_payments_business_id_paid_at_idx" ON "purchase_order_payments"("business_id", "paid_at");

-- CreateIndex
CREATE INDEX "cash_drawer_movements_purchase_payment_id_idx" ON "cash_drawer_movements"("purchase_payment_id");

-- AddForeignKey
ALTER TABLE "purchase_order_payments" ADD CONSTRAINT "purchase_order_payments_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order_payments" ADD CONSTRAINT "purchase_order_payments_purchase_order_id_fkey" FOREIGN KEY ("purchase_order_id") REFERENCES "purchase_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order_payments" ADD CONSTRAINT "purchase_order_payments_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_drawer_movements" ADD CONSTRAINT "cash_drawer_movements_purchase_payment_id_fkey" FOREIGN KEY ("purchase_payment_id") REFERENCES "purchase_order_payments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Pembayaran lama: kolom amount_paid belum pernah diisi aplikasi, jadi tidak ada yang perlu dipindah.
