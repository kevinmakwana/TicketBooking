import { prisma } from "../prisma.js";

/** Mark unpaid orders past expiry; releases reservations from inventory counts. */
export async function expireStaleOrders(): Promise<number> {
  const now = new Date();
  const expired = await prisma.order.updateMany({
    where: {
      status: "pending_payment",
      expiresAt: { lte: now },
    },
    data: { status: "expired" },
  });
  if (expired.count > 0) {
    await prisma.orderTicket.updateMany({
      where: {
        status: "reserved",
        order: { status: "expired" },
      },
      data: { status: "cancelled" },
    });
  }
  return expired.count;
}
