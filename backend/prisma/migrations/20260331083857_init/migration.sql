-- CreateEnum
CREATE TYPE "OrderStatus" AS ENUM ('pending_payment', 'paid', 'expired', 'cancelled');

-- CreateEnum
CREATE TYPE "OrderTicketStatus" AS ENUM ('reserved', 'active', 'cancelled');

-- CreateTable
CREATE TABLE "Host" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "Host_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Event" (
    "id" TEXT NOT NULL,
    "host_id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "gst_rate" DECIMAL(5,4) NOT NULL DEFAULT 0.18,
    "cancellation_cutoff_at" TIMESTAMP(3),
    "cancellation_fee_flat_cents" INTEGER NOT NULL DEFAULT 0,
    "cancellation_fee_percent" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Event_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TicketTier" (
    "id" TEXT NOT NULL,
    "event_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sort" INTEGER NOT NULL DEFAULT 0,
    "base_price_cents" INTEGER NOT NULL,
    "capacity" INTEGER NOT NULL,
    "threshold_1_pct" INTEGER NOT NULL DEFAULT 70,
    "bump_1_pct" INTEGER NOT NULL DEFAULT 10,
    "threshold_2_pct" INTEGER NOT NULL DEFAULT 90,
    "bump_2_pct" INTEGER NOT NULL DEFAULT 10,

    CONSTRAINT "TicketTier_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PromoCode" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "description" TEXT,
    "discount_percent" INTEGER,
    "discount_flat_cents" INTEGER,
    "is_flat" BOOLEAN NOT NULL DEFAULT false,
    "max_uses" INTEGER,
    "used_count" INTEGER NOT NULL DEFAULT 0,
    "min_order_amount_cents" INTEGER NOT NULL DEFAULT 0,
    "valid_from" TIMESTAMP(3),
    "valid_to" TIMESTAMP(3),

    CONSTRAINT "PromoCode_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PromoCodeTier" (
    "promo_code_id" TEXT NOT NULL,
    "tier_id" TEXT NOT NULL,

    CONSTRAINT "PromoCodeTier_pkey" PRIMARY KEY ("promo_code_id","tier_id")
);

-- CreateTable
CREATE TABLE "Order" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "event_id" TEXT NOT NULL,
    "status" "OrderStatus" NOT NULL DEFAULT 'pending_payment',
    "promo_code_id" TEXT,
    "promo_snapshot_json" TEXT,
    "subtotal_cents" INTEGER NOT NULL,
    "discount_cents" INTEGER NOT NULL DEFAULT 0,
    "taxable_cents" INTEGER NOT NULL,
    "gst_cents" INTEGER NOT NULL,
    "total_cents" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "paid_at" TIMESTAMP(3),
    "payment_attempts" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Order_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrderTicket" (
    "id" TEXT NOT NULL,
    "order_id" TEXT NOT NULL,
    "tier_id" TEXT NOT NULL,
    "status" "OrderTicketStatus" NOT NULL DEFAULT 'reserved',
    "unit_price_locked_cents" INTEGER NOT NULL,
    "allocated_discount_cents" INTEGER NOT NULL DEFAULT 0,
    "net_line_cents" INTEGER NOT NULL,
    "gst_share_cents" INTEGER NOT NULL,
    "attendee_name" TEXT,
    "attendee_email" TEXT,
    "cancelled_at" TIMESTAMP(3),
    "refund_cents" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrderTicket_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PromoCode_code_key" ON "PromoCode"("code");

-- AddForeignKey
ALTER TABLE "Event" ADD CONSTRAINT "Event_host_id_fkey" FOREIGN KEY ("host_id") REFERENCES "Host"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TicketTier" ADD CONSTRAINT "TicketTier_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PromoCodeTier" ADD CONSTRAINT "PromoCodeTier_promo_code_id_fkey" FOREIGN KEY ("promo_code_id") REFERENCES "PromoCode"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PromoCodeTier" ADD CONSTRAINT "PromoCodeTier_tier_id_fkey" FOREIGN KEY ("tier_id") REFERENCES "TicketTier"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "Event"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_promo_code_id_fkey" FOREIGN KEY ("promo_code_id") REFERENCES "PromoCode"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderTicket" ADD CONSTRAINT "OrderTicket_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderTicket" ADD CONSTRAINT "OrderTicket_tier_id_fkey" FOREIGN KEY ("tier_id") REFERENCES "TicketTier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
