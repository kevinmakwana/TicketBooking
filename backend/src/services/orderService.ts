import { prisma } from "../prisma.js";
import { computeDynamicUnitPricePaise } from "../lib/pricing.js";
import {
  countReservedTickets,
  countSoldTickets,
  getTierInventorySnapshot,
  lockTicketTiersForUpdate,
} from "../lib/inventory.js";
import { computeOrderMoney } from "../lib/orderTotals.js";
import { expireStaleOrders } from "../lib/expire.js";
import {
  buildPromoLineDetails,
  computePromoDiscount,
  assertPromoUsable,
} from "./promo.js";
import { computeTicketRefundPaise } from "../lib/refund.js";

const ORDER_HOLD_MS = 10 * 60 * 1000;

function toNumberGst(d: { toNumber(): number } | null | undefined): number {
  if (d == null) return 0.18;
  return d.toNumber();
}

function expandTierIds(lines: { tierId: string; quantity: number }[]): string[] {
  const out: string[] = [];
  for (const l of lines) {
    for (let i = 0; i < l.quantity; i++) out.push(l.tierId);
  }
  return out;
}

export async function createOrder(input: {
  userId: string;
  eventId: string;
  lines: { tierId: string; quantity: number }[];
}) {
  await expireStaleOrders();
  if (input.lines.length === 0) throw new Error("No ticket lines.");

  const qtyByTier = new Map<string, number>();
  for (const l of input.lines) {
    qtyByTier.set(l.tierId, (qtyByTier.get(l.tierId) ?? 0) + l.quantity);
  }

  const tierIdsExpanded = expandTierIds(input.lines);

  return prisma.$transaction(async (tx) => {
    const event = await tx.event.findFirstOrThrow({
      where: { id: input.eventId },
    });
    const gstRate = toNumberGst(event.gstRate);

    await lockTicketTiersForUpdate(tx, [...qtyByTier.keys()]);

    const priceByTier = new Map<string, number>();
    for (const [tierId, qty] of qtyByTier) {
      const snap = await getTierInventorySnapshot(tx, tierId);
      if (snap.tier.eventId !== input.eventId) {
        throw new Error("One or more ticket tiers do not belong to this event.");
      }
      if (snap.available < qty) {
        throw new Error(
          `Not enough seats in ${snap.tier.name}: need ${qty}, have ${snap.available}.`
        );
      }
      const unit = computeDynamicUnitPricePaise(snap.tier, snap.sold, snap.reserved);
      priceByTier.set(tierId, unit);
    }

    const unitPricesPaise: number[] = tierIdsExpanded.map(
      (tid) => priceByTier.get(tid)!
    );

    const money = computeOrderMoney({
      gstRate,
      unitPricesPaise,
      discountPaise: 0,
    });

    const expiresAt = new Date(Date.now() + ORDER_HOLD_MS);

    const order = await tx.order.create({
      data: {
        userId: input.userId,
        eventId: input.eventId,
        status: "pending_payment",
        subtotalPaise: money.subtotalPaise,
        discountPaise: 0,
        taxablePaise: money.taxablePaise,
        gstPaise: money.gstPaise,
        totalPaise: money.totalPaise,
        expiresAt,
      },
    });

    for (let i = 0; i < unitPricesPaise.length; i++) {
      const pt = money.perTicket[i];
      await tx.orderTicket.create({
        data: {
          orderId: order.id,
          tierId: tierIdsExpanded[i],
          status: "reserved",
          unitPriceLockedPaise: unitPricesPaise[i],
          allocatedDiscountPaise: pt.allocatedDiscountPaise,
          netLinePaise: pt.netLinePaise,
          gstSharePaise: pt.gstSharePaise,
        },
      });
    }

    return tx.order.findUniqueOrThrow({
      where: { id: order.id },
      include: {
        tickets: { include: { tier: true } },
        event: true,
      },
    });
  });
}

export async function applyPromoToOrder(orderId: string, code: string) {
  await expireStaleOrders();
  const now = new Date();
  return prisma.$transaction(async (tx) => {
    const order = await tx.order.findFirst({
      where: { id: orderId, status: "pending_payment", expiresAt: { gt: now } },
      include: {
        tickets: true,
        event: true,
      },
    });
    if (!order) throw new Error("Order not found or not editable.");

    const promo = await tx.promoCode.findFirst({
      where: { code: code.trim().toUpperCase() },
      include: { tierRestrictions: true },
    });
    if (!promo) throw new Error("Invalid promo code.");

    assertPromoUsable(promo, now);

    const lines = order.tickets.map((t) => ({
      tierId: t.tierId,
      unitPriceLockedPaise: t.unitPriceLockedPaise,
    }));
    const { discountPaise } = computePromoDiscount(promo, lines);

    const gstRate = toNumberGst(order.event.gstRate);
    const unitPricesPaise = order.tickets.map((t) => t.unitPriceLockedPaise);
    const money = computeOrderMoney({
      gstRate,
      unitPricesPaise,
      discountPaise,
    });

    await tx.order.update({
      where: { id: orderId },
      data: {
        promoCodeId: promo.id,
        promoSnapshotJson: JSON.stringify({
          code: promo.code,
          discountPaise,
          description: promo.description,
        }),
        subtotalPaise: money.subtotalPaise,
        discountPaise: money.discountPaise,
        taxablePaise: money.taxablePaise,
        gstPaise: money.gstPaise,
        totalPaise: money.totalPaise,
      },
    });

    for (let i = 0; i < order.tickets.length; i++) {
      const pt = money.perTicket[i];
      await tx.orderTicket.update({
        where: { id: order.tickets[i].id },
        data: {
          allocatedDiscountPaise: pt.allocatedDiscountPaise,
          netLinePaise: pt.netLinePaise,
          gstSharePaise: pt.gstSharePaise,
        },
      });
    }

    return tx.order.findUniqueOrThrow({
      where: { id: orderId },
      include: { tickets: { include: { tier: true } }, event: true, promoCode: true },
    });
  });
}

export async function updateAttendees(
  orderId: string,
  attendees: { ticketId: string; name: string; email: string }[]
) {
  await expireStaleOrders();
  const now = new Date();
  return prisma.$transaction(async (tx) => {
    const order = await tx.order.findFirst({
      where: { id: orderId, status: "pending_payment", expiresAt: { gt: now } },
      include: { tickets: true },
    });
    if (!order) throw new Error("Order not found or not editable.");

    for (const a of attendees) {
      const t = order.tickets.find((x) => x.id === a.ticketId);
      if (!t) throw new Error(`Unknown ticket ${a.ticketId}`);
      await tx.orderTicket.update({
        where: { id: a.ticketId },
        data: { attendeeName: a.name, attendeeEmail: a.email },
      });
    }

    return tx.order.findUniqueOrThrow({
      where: { id: orderId },
      include: { tickets: { include: { tier: true } }, event: true },
    });
  });
}

async function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

/** Simulated payment (set PAYMENT_SIM_OUTCOME=success|failure for tests). */
export function paymentSimulationOutcome(): boolean {
  const v = process.env.PAYMENT_SIM_OUTCOME;
  if (v === "success") return true;
  if (v === "failure") return false;
  return Math.random() < 0.8;
}

export async function payOrder(orderId: string) {
  await expireStaleOrders();
  const now = new Date();
  await sleep(Number(process.env.PAYMENT_SIM_DELAY_MS ?? "2000"));
  const success = paymentSimulationOutcome();

  if (!success) {
    await prisma.order.update({
      where: { id: orderId },
      data: { paymentAttempts: { increment: 1 } },
    });
    throw new Error("Payment declined (simulated). Try again.");
  }

  return prisma.$transaction(async (tx) => {
    const order = await tx.order.findFirst({
      where: { id: orderId, status: "pending_payment", expiresAt: { gt: now } },
      include: { tickets: true, promoCode: true },
    });
    if (!order) throw new Error("Order not found, expired, or already paid.");

    for (const t of order.tickets) {
      if (!t.attendeeName?.trim() || !t.attendeeEmail?.trim()) {
        throw new Error("All attendees must have name and email before payment.");
      }
    }

    await tx.orderTicket.updateMany({
      where: { orderId },
      data: { status: "active" },
    });

    await tx.order.update({
      where: { id: orderId },
      data: {
        status: "paid",
        paidAt: new Date(),
        paymentAttempts: { increment: 1 },
      },
    });

    if (order.promoCodeId) {
      await tx.promoCode.update({
        where: { id: order.promoCodeId },
        data: { usedCount: { increment: 1 } },
      });
    }

    return tx.order.findUniqueOrThrow({
      where: { id: orderId },
      include: { tickets: { include: { tier: true } }, event: true, promoCode: true },
    });
  });
}

export async function cancelTicket(orderId: string, ticketId: string, userId: string) {
  await expireStaleOrders();
  return prisma.$transaction(async (tx) => {
    const order = await tx.order.findFirst({
      where: { id: orderId, userId, status: "paid" },
      include: { event: true, tickets: true },
    });
    if (!order) throw new Error("Order not found or not paid.");

    const ev = order.event;
    if (ev.cancellationCutoffAt && new Date() > ev.cancellationCutoffAt) {
      throw new Error("Cancellation window has closed.");
    }

    const ticket = order.tickets.find((t) => t.id === ticketId);
    if (!ticket || ticket.status !== "active") {
      throw new Error("Ticket not active.");
    }

    const { refundPaise } = computeTicketRefundPaise({
      netLinePaise: ticket.netLinePaise,
      gstSharePaise: ticket.gstSharePaise,
      feeFlatPaise: ev.cancellationFeeFlatPaise,
      feePercent: ev.cancellationFeePercent,
    });

    await tx.orderTicket.update({
      where: { id: ticketId },
      data: {
        status: "cancelled",
        cancelledAt: new Date(),
        refundPaise,
      },
    });

    const remaining = await tx.orderTicket.count({
      where: { orderId, status: "active" },
    });
    if (remaining === 0) {
      await tx.order.update({
        where: { id: orderId },
        data: { status: "cancelled" },
      });
    } else {
      await tx.order.update({
        where: { id: orderId },
        data: { status: "paid" },
      });
    }

    return tx.orderTicket.findUniqueOrThrow({
      where: { id: ticketId },
      include: { tier: true, order: { include: { event: true } } },
    });
  });
}

export async function getOrder(orderId: string, userId?: string) {
  await expireStaleOrders();
  const order = await prisma.order.findFirst({
    where: userId ? { id: orderId, userId } : { id: orderId },
    include: {
      tickets: { include: { tier: true } },
      event: true,
      promoCode: true,
    },
  });
  return order;
}

export async function validatePromoPreview(input: {
  eventId: string;
  code: string;
  lines: { tierId: string; quantity: number }[];
}) {
  await expireStaleOrders();
  const now = new Date();
  const promo = await prisma.promoCode.findFirst({
    where: { code: input.code.trim().toUpperCase() },
    include: { tierRestrictions: true },
  });
  if (!promo) return { ok: false as const, error: "Invalid code." };
  try {
    assertPromoUsable(promo, now);
  } catch (e) {
    return { ok: false as const, error: (e as Error).message };
  }

  const tierIdsExpanded = expandTierIds(input.lines);
  const unitPricesPaise: number[] = [];
  for (const tid of tierIdsExpanded) {
    const sold = await countSoldTickets(prisma, tid);
    const reserved = await countReservedTickets(prisma, tid);
    const tier = await prisma.ticketTier.findUniqueOrThrow({ where: { id: tid } });
    if (tier.eventId !== input.eventId) {
      return { ok: false as const, error: "One or more ticket tiers do not belong to this event." };
    }
    unitPricesPaise.push(
      computeDynamicUnitPricePaise(tier, sold, reserved)
    );
  }

  const lines = tierIdsExpanded.map((tierId, i) => ({
    tierId,
    unitPriceLockedPaise: unitPricesPaise[i],
  }));

  const tierNames = new Map<string, string>();
  for (const tid of new Set(tierIdsExpanded)) {
    const tierRow = await prisma.ticketTier.findUniqueOrThrow({ where: { id: tid } });
    tierNames.set(tierRow.id, tierRow.name);
  }
  const lineDetails = buildPromoLineDetails(promo, lines, tierNames);

  try {
    const { discountPaise, eligibleSubtotalPaise } = computePromoDiscount(
      promo,
      lines
    );
    return {
      ok: true as const,
      discountPaise,
      eligibleSubtotalPaise,
      message: promo.description ?? "Promo applied.",
      lineDetails,
    };
  } catch (e) {
    return {
      ok: false as const,
      error: (e as Error).message,
      lineDetails,
    };
  }
}
