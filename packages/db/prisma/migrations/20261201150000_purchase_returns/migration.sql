-- Retur barang ke supplier: jumlah yang dikembalikan per baris PO.

ALTER TABLE "purchase_order_items" ADD COLUMN "quantity_returned" DECIMAL(14,3) NOT NULL DEFAULT 0;
