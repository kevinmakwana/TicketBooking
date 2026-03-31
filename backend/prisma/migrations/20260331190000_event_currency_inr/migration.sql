-- All monetary amounts on events are stored in minor units (paise for INR).
ALTER TABLE "Event" ADD COLUMN "currency" TEXT NOT NULL DEFAULT 'INR';
