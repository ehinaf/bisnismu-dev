-- Target omzet per outlet (Dashboard).

-- CreateTable
CREATE TABLE "outlet_sales_targets" (
    "outlet_id" UUID NOT NULL,
    "business_id" UUID NOT NULL,
    "daily_amount" DECIMAL(14,2),
    "monthly_amount" DECIMAL(14,2),
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "outlet_sales_targets_pkey" PRIMARY KEY ("outlet_id")
);

-- CreateIndex
CREATE INDEX "outlet_sales_targets_business_id_idx" ON "outlet_sales_targets"("business_id");

-- AddForeignKey
ALTER TABLE "outlet_sales_targets" ADD CONSTRAINT "outlet_sales_targets_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "outlet_sales_targets" ADD CONSTRAINT "outlet_sales_targets_outlet_id_fkey" FOREIGN KEY ("outlet_id") REFERENCES "outlets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

