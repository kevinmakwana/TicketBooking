-- Align DB with Prisma @db.Uuid: Prisma binds uuid-shaped values as PostgreSQL uuid type;
-- TEXT columns caused "operator does not exist: text = uuid" on generated queries.

ALTER TABLE "OrderTicket" DROP CONSTRAINT "OrderTicket_order_id_fkey";
ALTER TABLE "OrderTicket" DROP CONSTRAINT "OrderTicket_tier_id_fkey";
ALTER TABLE "Order" DROP CONSTRAINT "Order_event_id_fkey";
ALTER TABLE "Order" DROP CONSTRAINT "Order_promo_code_id_fkey";
ALTER TABLE "PromoCodeTier" DROP CONSTRAINT "PromoCodeTier_promo_code_id_fkey";
ALTER TABLE "PromoCodeTier" DROP CONSTRAINT "PromoCodeTier_tier_id_fkey";
ALTER TABLE "TicketTier" DROP CONSTRAINT "TicketTier_event_id_fkey";
ALTER TABLE "Event" DROP CONSTRAINT "Event_host_id_fkey";

ALTER TABLE "Host" ALTER COLUMN "id" SET DATA TYPE uuid USING "id"::uuid;

ALTER TABLE "Event" ALTER COLUMN "id" SET DATA TYPE uuid USING "id"::uuid;
ALTER TABLE "Event" ALTER COLUMN "host_id" SET DATA TYPE uuid USING "host_id"::uuid;

ALTER TABLE "TicketTier" ALTER COLUMN "id" SET DATA TYPE uuid USING "id"::uuid;
ALTER TABLE "TicketTier" ALTER COLUMN "event_id" SET DATA TYPE uuid USING "event_id"::uuid;

ALTER TABLE "PromoCode" ALTER COLUMN "id" SET DATA TYPE uuid USING "id"::uuid;

ALTER TABLE "PromoCodeTier" ALTER COLUMN "promo_code_id" SET DATA TYPE uuid USING "promo_code_id"::uuid;
ALTER TABLE "PromoCodeTier" ALTER COLUMN "tier_id" SET DATA TYPE uuid USING "tier_id"::uuid;

ALTER TABLE "Order" ALTER COLUMN "id" SET DATA TYPE uuid USING "id"::uuid;
ALTER TABLE "Order" ALTER COLUMN "event_id" SET DATA TYPE uuid USING "event_id"::uuid;
ALTER TABLE "Order" ALTER COLUMN "promo_code_id" SET DATA TYPE uuid USING "promo_code_id"::uuid;

ALTER TABLE "OrderTicket" ALTER COLUMN "id" SET DATA TYPE uuid USING "id"::uuid;
ALTER TABLE "OrderTicket" ALTER COLUMN "order_id" SET DATA TYPE uuid USING "order_id"::uuid;
ALTER TABLE "OrderTicket" ALTER COLUMN "tier_id" SET DATA TYPE uuid USING "tier_id"::uuid;

ALTER TABLE "Event" ADD CONSTRAINT "Event_host_id_fkey" FOREIGN KEY ("host_id") REFERENCES "Host"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TicketTier" ADD CONSTRAINT "TicketTier_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PromoCodeTier" ADD CONSTRAINT "PromoCodeTier_promo_code_id_fkey" FOREIGN KEY ("promo_code_id") REFERENCES "PromoCode"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PromoCodeTier" ADD CONSTRAINT "PromoCodeTier_tier_id_fkey" FOREIGN KEY ("tier_id") REFERENCES "TicketTier"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Order" ADD CONSTRAINT "Order_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "Event"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Order" ADD CONSTRAINT "Order_promo_code_id_fkey" FOREIGN KEY ("promo_code_id") REFERENCES "PromoCode"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "OrderTicket" ADD CONSTRAINT "OrderTicket_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "OrderTicket" ADD CONSTRAINT "OrderTicket_tier_id_fkey" FOREIGN KEY ("tier_id") REFERENCES "TicketTier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
