import { Prisma, type PrismaClient } from "../generated/prisma/client.js";
import { computeDynamicUnitPricePaise } from "./pricing.js";

type Tx = Omit<
  PrismaClient,
  "$connect" | "$disconnect" | "$on" | "$transaction" | "$extends"
>;

/**
 * Serialize concurrent checkouts for the same tiers: blocks until other
 * transactions release. Lock in sorted id order to avoid deadlocks.
 */
export async function lockTicketTiersForUpdate(tx: Tx, tierIds: string[]) {
  const sorted = [...new Set(tierIds)].sort();
  if (sorted.length === 0) return;
  const list = Prisma.join(
    sorted.map((id) => Prisma.sql`${id}::uuid`),
    ", "
  );
  await tx.$queryRaw(Prisma.sql`
    SELECT id FROM "TicketTier"
    WHERE id IN (${list})
    ORDER BY id
    FOR UPDATE
  `);
}

export async function countSoldTickets(tx: Tx, tierId: string): Promise<number> {
  const r = await tx.orderTicket.count({
    where: {
      tierId,
      status: "active",
      order: { status: "paid" },
    },
  });
  return r;
}

export async function countReservedTickets(tx: Tx, tierId: string): Promise<number> {
  const r = await tx.orderTicket.count({
    where: {
      tierId,
      status: "reserved",
      order: {
        status: "pending_payment",
        expiresAt: { gt: new Date() },
      },
    },
  });
  return r;
}

export async function getTierInventorySnapshot(tx: Tx, tierId: string) {
  const tier = await tx.ticketTier.findUniqueOrThrow({ where: { id: tierId } });
  const sold = await countSoldTickets(tx, tierId);
  const reserved = await countReservedTickets(tx, tierId);
  const available = tier.capacity - sold - reserved;
  const currentUnitPricePaise = computeDynamicUnitPricePaise(tier, sold, reserved);
  const pctSold = tier.capacity > 0 ? ((sold + reserved) / tier.capacity) * 100 : 0;
  return {
    tier,
    sold,
    reserved,
    available,
    currentUnitPricePaise,
    percentSoldCommitted: pctSold,
  };
}
