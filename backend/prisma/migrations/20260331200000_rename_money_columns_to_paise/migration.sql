-- Indian Rupee minor units: paise (rename legacy *cents column names).
ALTER TABLE "Event" RENAME COLUMN "cancellation_fee_flat_cents" TO "cancellation_fee_flat_paise";
ALTER TABLE "TicketTier" RENAME COLUMN "base_price_cents" TO "base_price_paise";
ALTER TABLE "PromoCode" RENAME COLUMN "discount_flat_cents" TO "discount_flat_paise";
ALTER TABLE "PromoCode" RENAME COLUMN "min_order_amount_cents" TO "min_order_amount_paise";
ALTER TABLE "Order" RENAME COLUMN "subtotal_cents" TO "subtotal_paise";
ALTER TABLE "Order" RENAME COLUMN "discount_cents" TO "discount_paise";
ALTER TABLE "Order" RENAME COLUMN "taxable_cents" TO "taxable_paise";
ALTER TABLE "Order" RENAME COLUMN "gst_cents" TO "gst_paise";
ALTER TABLE "Order" RENAME COLUMN "total_cents" TO "total_paise";
ALTER TABLE "OrderTicket" RENAME COLUMN "unit_price_locked_cents" TO "unit_price_locked_paise";
ALTER TABLE "OrderTicket" RENAME COLUMN "allocated_discount_cents" TO "allocated_discount_paise";
ALTER TABLE "OrderTicket" RENAME COLUMN "net_line_cents" TO "net_line_paise";
ALTER TABLE "OrderTicket" RENAME COLUMN "gst_share_cents" TO "gst_share_paise";
ALTER TABLE "OrderTicket" RENAME COLUMN "refund_cents" TO "refund_paise";
