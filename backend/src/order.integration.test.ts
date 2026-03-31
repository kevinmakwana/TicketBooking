import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { prisma } from "./prisma.js";
import {
  applyPromoToOrder,
  cancelTicket,
  createOrder,
  getOrder,
  payOrder,
  updateAttendees,
  validatePromoPreview,
} from "./services/orderService.js";
import { expireStaleOrders } from "./lib/expire.js";
import { computeTicketRefundPaise } from "./lib/refund.js";

/** True only if DATABASE_URL is set and Postgres accepts a connection (not just present in .env). */
async function integrationCanRun(): Promise<boolean> {
  if (!process.env.DATABASE_URL) return false;
  try {
    await prisma.$connect();
    await prisma.$disconnect();
    return true;
  } catch {
    return false;
  }
}

const RUN = await integrationCanRun();

const httpApp = createApp();

describe.skipIf(!RUN)("integration: orders + inventory (needs DATABASE_URL)", () => {
  let hostId: string;
  let eventAId: string;
  let tierA1Id: string;
  let tierA2Id: string;
  let tierRaceId: string;
  let tierBumpId: string;
  let eventBId: string;
  let tierB1Id: string;

  beforeAll(async () => {
    process.env.PAYMENT_SIM_DELAY_MS = "0";
    await prisma.$connect();

    const host = await prisma.host.create({
      data: { name: `Test host ${randomUUID()}` },
    });
    hostId = host.id;

    const evA = await prisma.event.create({
      data: {
        hostId,
        title: "Integration event A",
        gstRate: 0.18,
        cancellationCutoffAt: new Date(Date.now() + 7 * 86400000),
        cancellationFeeFlatPaise: 0,
        cancellationFeePercent: 0,
        tiers: {
          create: [
            {
              name: "Solo",
              sort: 0,
              basePricePaise: 5000,
              capacity: 1,
              threshold1Pct: 70,
              bump1Pct: 10,
              threshold2Pct: 90,
              bump2Pct: 10,
            },
            {
              name: "Group",
              sort: 1,
              basePricePaise: 4000,
              capacity: 100,
              threshold1Pct: 70,
              bump1Pct: 10,
              threshold2Pct: 90,
              bump2Pct: 10,
            },
            {
              name: "RacePool",
              sort: 2,
              basePricePaise: 3000,
              capacity: 3,
              threshold1Pct: 70,
              bump1Pct: 10,
              threshold2Pct: 90,
              bump2Pct: 10,
            },
            {
              name: "BumpPool",
              sort: 3,
              basePricePaise: 1000,
              capacity: 10,
              threshold1Pct: 70,
              bump1Pct: 10,
              threshold2Pct: 90,
              bump2Pct: 10,
            },
          ],
        },
      },
      include: { tiers: { orderBy: { sort: "asc" } } },
    });
    eventAId = evA.id;
    tierA1Id = evA.tiers[0].id;
    tierA2Id = evA.tiers[1].id;
    tierRaceId = evA.tiers[2].id;
    tierBumpId = evA.tiers[3].id;

    const evB = await prisma.event.create({
      data: {
        hostId,
        title: "Integration event B",
        gstRate: 0.18,
        tiers: {
          create: {
            name: "Other",
            sort: 0,
            basePricePaise: 9999,
            capacity: 50,
            threshold1Pct: 70,
            bump1Pct: 10,
            threshold2Pct: 90,
            bump2Pct: 10,
          },
        },
      },
      include: { tiers: true },
    });
    eventBId = evB.id;
    tierB1Id = evB.tiers[0].id;
  });

  afterAll(async () => {
    if (!RUN) return;
    const eventIds = [eventAId, eventBId].filter((id): id is string => Boolean(id));
    if (eventIds.length === 0) {
      await prisma.$disconnect().catch(() => {});
      return;
    }
    try {
      await prisma.orderTicket.deleteMany({
        where: { tier: { eventId: { in: eventIds } } },
      });
      await prisma.order.deleteMany({
        where: { eventId: { in: eventIds } },
      });
      await prisma.ticketTier.deleteMany({
        where: { eventId: { in: eventIds } },
      });
      await prisma.event.deleteMany({ where: { id: { in: eventIds } } });
      if (hostId) {
        await prisma.host.deleteMany({ where: { id: hostId } });
      }
    } catch {
      /* best-effort cleanup */
    }
    await prisma.$disconnect().catch(() => {});
  });

  async function expireOrder(orderId: string) {
    await prisma.order.update({
      where: { id: orderId },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await expireStaleOrders();
  }

  it("negative: rejects tier from a different event", async () => {
    await expect(
      createOrder({
        userId: "u1",
        eventId: eventAId,
        lines: [{ tierId: tierB1Id, quantity: 1 }],
      })
    ).rejects.toThrow(/belong/);
  });

  it("negative: concurrent last-seat checkouts — only one succeeds; releases Solo hold", async () => {
    const results = await Promise.allSettled([
      createOrder({
        userId: "race-a",
        eventId: eventAId,
        lines: [{ tierId: tierA1Id, quantity: 1 }],
      }),
      createOrder({
        userId: "race-b",
        eventId: eventAId,
        lines: [{ tierId: tierA1Id, quantity: 1 }],
      }),
    ]);
    const ok = results.filter((r) => r.status === "fulfilled");
    const bad = results.filter((r) => r.status === "rejected");
    expect(ok).toHaveLength(1);
    expect(bad).toHaveLength(1);
    expect((bad[0] as PromiseRejectedResult).reason.message).toMatch(/enough seats/i);

    const winner = (ok[0] as PromiseFulfilledResult<{ id: string }>).value;
    await expireOrder(winner.id);
  });

  it("negative: concurrent requests for last 3 seats — qty 2 vs qty 3, only one succeeds", async () => {
    const results = await Promise.allSettled([
      createOrder({
        userId: "race-2",
        eventId: eventAId,
        lines: [{ tierId: tierRaceId, quantity: 2 }],
      }),
      createOrder({
        userId: "race-3",
        eventId: eventAId,
        lines: [{ tierId: tierRaceId, quantity: 3 }],
      }),
    ]);
    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason.message).toMatch(/enough seats/i);

    const order = (fulfilled[0] as PromiseFulfilledResult<{ id: string }>).value;
    await expireOrder(order.id);
  });

  it("reserved holds count toward dynamic price — next buyer sees bumped unit price", async () => {
    const hold = await createOrder({
      userId: "hold-user",
      eventId: eventAId,
      lines: [{ tierId: tierBumpId, quantity: 8 }],
    });
    expect(hold.tickets[0]?.unitPriceLockedPaise).toBe(1000);

    const next = await createOrder({
      userId: "next-user",
      eventId: eventAId,
      lines: [{ tierId: tierBumpId, quantity: 1 }],
    });
    expect(next.tickets[0]?.unitPriceLockedPaise).toBe(1100);

    await expireOrder(hold.id);
    await expireOrder(next.id);
  });

  it("positive: mixed tiers group order, partial cancel; refund matches computeTicketRefundPaise", async () => {
    const uid = "mixed-user";
    const order = await createOrder({
      userId: uid,
      eventId: eventAId,
      lines: [
        { tierId: tierA2Id, quantity: 2 },
        { tierId: tierBumpId, quantity: 2 },
      ],
    });
    expect(order.tickets).toHaveLength(4);

    await updateAttendees(order.id, [
      { ticketId: order.tickets[0].id, name: "Gen 1", email: "g1@test.dev" },
      { ticketId: order.tickets[1].id, name: "Gen 2", email: "g2@test.dev" },
      { ticketId: order.tickets[2].id, name: "Vip 1", email: "v1@test.dev" },
      { ticketId: order.tickets[3].id, name: "Vip 2", email: "v2@test.dev" },
    ]);

    process.env.PAYMENT_SIM_OUTCOME = "success";
    const paid = await payOrder(order.id);
    expect(paid.status).toBe("paid");

    const before = await getOrder(order.id, uid);
    const victim = before!.tickets[0];
    const expected = computeTicketRefundPaise({
      netLinePaise: victim.netLinePaise,
      gstSharePaise: victim.gstSharePaise,
      feeFlatPaise: 0,
      feePercent: 0,
    });

    await cancelTicket(order.id, victim.id, uid);

    const after = await getOrder(order.id, uid);
    expect(after!.status).toBe("paid");
    const cancelled = after!.tickets.find((t) => t.id === victim.id);
    expect(cancelled?.status).toBe("cancelled");
    expect(cancelled?.refundPaise).toBe(expected.refundPaise);
  });

  it("positive: checkout, pay, partial cancel; order shows refund totals", async () => {
    const uid = "lifecycle-user";
    const order = await createOrder({
      userId: uid,
      eventId: eventAId,
      lines: [{ tierId: tierA2Id, quantity: 2 }],
    });
    const tix = order.tickets;
    expect(tix).toHaveLength(2);

    await updateAttendees(order.id, [
      { ticketId: tix[0].id, name: "A One", email: "a1@test.dev" },
      { ticketId: tix[1].id, name: "A Two", email: "a2@test.dev" },
    ]);

    process.env.PAYMENT_SIM_OUTCOME = "success";
    const paid = await payOrder(order.id);
    expect(paid.status).toBe("paid");

    await cancelTicket(order.id, tix[0].id, uid);

    const view = await getOrder(order.id, uid);
    expect(view).not.toBeNull();
    const refunded = view!.tickets.reduce((s, x) => s + (x.refundPaise ?? 0), 0);
    expect(refunded).toBeGreaterThan(0);

    expect(view!.totalPaise - refunded).toBeGreaterThan(0);
  });

  it("partial refund with flat + percent cancellation fees", async () => {
    const evFee = await prisma.event.create({
      data: {
        hostId,
        title: "Fee event",
        gstRate: 0.18,
        cancellationCutoffAt: new Date(Date.now() + 7 * 86400000),
        cancellationFeeFlatPaise: 100,
        cancellationFeePercent: 5,
        tiers: {
          create: {
            name: "FeeTier",
            sort: 0,
            basePricePaise: 5000,
            capacity: 20,
            threshold1Pct: 70,
            bump1Pct: 10,
            threshold2Pct: 90,
            bump2Pct: 10,
          },
        },
      },
      include: { tiers: true },
    });
    const tierFee = evFee.tiers[0].id;
    const uid = "fee-user";
    process.env.PAYMENT_SIM_OUTCOME = "success";
    const ord = await createOrder({
      userId: uid,
      eventId: evFee.id,
      lines: [{ tierId: tierFee, quantity: 1 }],
    });
    await updateAttendees(ord.id, [
      { ticketId: ord.tickets[0].id, name: "Fee", email: "fee@test.dev" },
    ]);
    await payOrder(ord.id);

    const o = await getOrder(ord.id, uid);
    const t = o!.tickets[0];
    const expected = computeTicketRefundPaise({
      netLinePaise: t.netLinePaise,
      gstSharePaise: t.gstSharePaise,
      feeFlatPaise: 100,
      feePercent: 5,
    });
    await cancelTicket(ord.id, t.id, uid);
    const after = await getOrder(ord.id, uid);
    expect(after!.tickets[0].refundPaise).toBe(expected.refundPaise);

    await prisma.orderTicket.deleteMany({ where: { order: { eventId: evFee.id } } });
    await prisma.order.deleteMany({ where: { eventId: evFee.id } });
    await prisma.ticketTier.deleteMany({ where: { eventId: evFee.id } });
    await prisma.event.delete({ where: { id: evFee.id } });
  });

  it("payment retry: failure then success", async () => {
    const order = await createOrder({
      userId: "retry-user",
      eventId: eventAId,
      lines: [{ tierId: tierA2Id, quantity: 1 }],
    });
    const tid = order.tickets[0].id;
    await updateAttendees(order.id, [
      { ticketId: tid, name: "Retry", email: "r@test.dev" },
    ]);

    process.env.PAYMENT_SIM_OUTCOME = "failure";
    await expect(payOrder(order.id)).rejects.toThrow(/declined/i);

    process.env.PAYMENT_SIM_OUTCOME = "success";
    const paid = await payOrder(order.id);
    expect(paid.status).toBe("paid");
  });

  it("expireStaleOrders releases reserved inventory", async () => {
    const order = await createOrder({
      userId: "expire-user",
      eventId: eventAId,
      lines: [{ tierId: tierA2Id, quantity: 1 }],
    });
    await prisma.order.update({
      where: { id: order.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await expireStaleOrders();
    const o = await prisma.order.findUnique({ where: { id: order.id } });
    expect(o?.status).toBe("expired");
    const stillReserved = await prisma.orderTicket.count({
      where: {
        tierId: tierA2Id,
        status: "reserved",
        order: { status: "pending_payment", expiresAt: { gt: new Date() } },
      },
    });
    expect(stillReserved).toBe(0);
  });

  it("payOrder rejected when order already expired", async () => {
    const order = await createOrder({
      userId: "late-pay",
      eventId: eventAId,
      lines: [{ tierId: tierA2Id, quantity: 1 }],
    });
    await updateAttendees(order.id, [
      {
        ticketId: order.tickets[0].id,
        name: "Late",
        email: "late@test.dev",
      },
    ]);
    await expireOrder(order.id);
    process.env.PAYMENT_SIM_OUTCOME = "success";
    await expect(payOrder(order.id)).rejects.toThrow(/not found|expired|already paid/i);
  });

  it("double cancel same ticket is rejected", async () => {
    const uid = "dbl-cancel";
    process.env.PAYMENT_SIM_OUTCOME = "success";
    const order = await createOrder({
      userId: uid,
      eventId: eventAId,
      lines: [{ tierId: tierA2Id, quantity: 2 }],
    });
    await updateAttendees(order.id, [
      { ticketId: order.tickets[0].id, name: "D", email: "d@test.dev" },
      { ticketId: order.tickets[1].id, name: "E", email: "e@test.dev" },
    ]);
    await payOrder(order.id);
    const tid = order.tickets[0].id;
    await cancelTicket(order.id, tid, uid);
    await expect(cancelTicket(order.id, tid, uid)).rejects.toThrow(/not active/i);
  });

  it("cancel rejected for wrong user", async () => {
    const uid = "owner";
    process.env.PAYMENT_SIM_OUTCOME = "success";
    const order = await createOrder({
      userId: uid,
      eventId: eventAId,
      lines: [{ tierId: tierA2Id, quantity: 1 }],
    });
    await updateAttendees(order.id, [
      { ticketId: order.tickets[0].id, name: "O", email: "o@test.dev" },
    ]);
    await payOrder(order.id);
    await expect(
      cancelTicket(order.id, order.tickets[0].id, "someone-else")
    ).rejects.toThrow(/not found|not paid/i);
  });

  it("promo preview: tier restriction shows ineligible lines", async () => {
    const code = `TIER_${randomUUID().slice(0, 8)}`.toUpperCase();
    await prisma.promoCode.create({
      data: {
        code,
        discountPercent: 10,
        isFlat: false,
        usedCount: 0,
        minOrderAmountPaise: 0,
        tierRestrictions: { create: [{ tierId: tierA1Id }] },
      },
    });
    try {
      const r = await validatePromoPreview({
        eventId: eventAId,
        code,
        lines: [{ tierId: tierA2Id, quantity: 1 }],
      });
      expect(r.ok).toBe(false);
      if (!r.ok) {
        expect(r.error).toMatch(/tier restrictions/i);
      }
      if ("lineDetails" in r && r.lineDetails) {
        expect(r.lineDetails.length).toBe(1);
        expect(r.lineDetails[0].eligible).toBe(false);
        expect(r.lineDetails[0].reason).toBe("tier_excluded_by_promo");
      }
    } finally {
      await prisma.promoCode.deleteMany({ where: { code } });
    }
  });

  it("promo preview: valid code returns discount and ok", async () => {
    const code = `OK_${randomUUID().slice(0, 8)}`.toUpperCase();
    await prisma.promoCode.create({
      data: {
        code,
        discountPercent: 10,
        isFlat: false,
        usedCount: 0,
        minOrderAmountPaise: 0,
      },
    });
    try {
      const r = await validatePromoPreview({
        eventId: eventAId,
        code,
        lines: [{ tierId: tierA2Id, quantity: 2 }],
      });
      expect(r.ok).toBe(true);
      if (r.ok) {
        expect(r.discountPaise).toBeGreaterThan(0);
        expect(r.eligibleSubtotalPaise).toBeGreaterThan(0);
      }
    } finally {
      await prisma.promoCode.deleteMany({ where: { code } });
    }
  });

  it("cancel rejected after cancellation cutoff", async () => {
    const evCut = await prisma.event.create({
      data: {
        hostId,
        title: "Past cutoff",
        gstRate: 0.18,
        cancellationCutoffAt: new Date(Date.now() - 86400000),
        tiers: {
          create: {
            name: "C",
            sort: 0,
            basePricePaise: 2000,
            capacity: 20,
            threshold1Pct: 70,
            bump1Pct: 10,
            threshold2Pct: 90,
            bump2Pct: 10,
          },
        },
      },
      include: { tiers: true },
    });
    const tierC = evCut.tiers[0].id;
    process.env.PAYMENT_SIM_OUTCOME = "success";
    const ord = await createOrder({
      userId: "cut-user",
      eventId: evCut.id,
      lines: [{ tierId: tierC, quantity: 1 }],
    });
    await updateAttendees(ord.id, [
      {
        ticketId: ord.tickets[0].id,
        name: "X",
        email: "x@test.dev",
      },
    ]);
    await payOrder(ord.id);
    await expect(
      cancelTicket(ord.id, ord.tickets[0].id, "cut-user")
    ).rejects.toThrow(/closed|window/i);
    await prisma.orderTicket.deleteMany({ where: { order: { eventId: evCut.id } } });
    await prisma.order.deleteMany({ where: { eventId: evCut.id } });
    await prisma.ticketTier.deleteMany({ where: { eventId: evCut.id } });
    await prisma.event.delete({ where: { id: evCut.id } });
  });

  it("promo maxUses: second order cannot apply after first paid", async () => {
    const code = `MAX1_${randomUUID().slice(0, 8)}`.toUpperCase();
    await prisma.promoCode.create({
      data: {
        code,
        discountPercent: 5,
        isFlat: false,
        maxUses: 1,
        usedCount: 0,
        minOrderAmountPaise: 0,
      },
    });
    try {
      process.env.PAYMENT_SIM_OUTCOME = "success";
      const o1 = await createOrder({
        userId: "pm1",
        eventId: eventAId,
        lines: [{ tierId: tierA2Id, quantity: 1 }],
      });
      await updateAttendees(o1.id, [
        {
          ticketId: o1.tickets[0].id,
          name: "P",
          email: "p1@test.dev",
        },
      ]);
      await applyPromoToOrder(o1.id, code);
      await payOrder(o1.id);

      const o2 = await createOrder({
        userId: "pm2",
        eventId: eventAId,
        lines: [{ tierId: tierA2Id, quantity: 1 }],
      });
      await expect(applyPromoToOrder(o2.id, code)).rejects.toThrow(/usage limit/i);
    } finally {
      await prisma.promoCode.deleteMany({ where: { code } });
    }
  });

  it("applyPromoToOrder rejects when subtotal below promo minimum order", async () => {
    const code = `MINORD_${randomUUID().slice(0, 8)}`.toUpperCase();
    await prisma.promoCode.create({
      data: {
        code,
        discountPercent: 10,
        isFlat: false,
        usedCount: 0,
        minOrderAmountPaise: 500_000,
      },
    });
    let orderId: string | undefined;
    try {
      const order = await createOrder({
        userId: "min-ord-user",
        eventId: eventAId,
        lines: [{ tierId: tierA2Id, quantity: 1 }],
      });
      orderId = order.id;
      await expect(applyPromoToOrder(order.id, code)).rejects.toThrow(
        /minimum order/i
      );
    } finally {
      await prisma.promoCode.deleteMany({ where: { code } });
      if (orderId) {
        await prisma.orderTicket.deleteMany({ where: { orderId } });
        await prisma.order.deleteMany({ where: { id: orderId } });
      }
    }
  });

  it("validatePromoPreview: min order amount returns ok false", async () => {
    const code = `MINPREV_${randomUUID().slice(0, 8)}`.toUpperCase();
    await prisma.promoCode.create({
      data: {
        code,
        discountPercent: 10,
        isFlat: false,
        usedCount: 0,
        minOrderAmountPaise: 500_000,
      },
    });
    try {
      const r = await validatePromoPreview({
        eventId: eventAId,
        code,
        lines: [{ tierId: tierA2Id, quantity: 1 }],
      });
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error).toMatch(/minimum order/i);
    } finally {
      await prisma.promoCode.deleteMany({ where: { code } });
    }
  });

  it("payOrder waits PAYMENT_SIM_DELAY_MS before completing", async () => {
    const prevDelay = process.env.PAYMENT_SIM_DELAY_MS;
    process.env.PAYMENT_SIM_DELAY_MS = "50";
    process.env.PAYMENT_SIM_OUTCOME = "success";
    try {
      const order = await createOrder({
        userId: "delay-user",
        eventId: eventAId,
        lines: [{ tierId: tierA2Id, quantity: 1 }],
      });
      await updateAttendees(order.id, [
        {
          ticketId: order.tickets[0].id,
          name: "Delay",
          email: "delay@test.dev",
        },
      ]);
      const t0 = Date.now();
      await payOrder(order.id);
      expect(Date.now() - t0).toBeGreaterThanOrEqual(45);
    } finally {
      process.env.PAYMENT_SIM_DELAY_MS = prevDelay ?? "0";
    }
  });

  it("applyPromo + pay: order totals reflect discount", async () => {
    const code = `SAVE10_${randomUUID().slice(0, 8)}`.toUpperCase();
    await prisma.promoCode.create({
      data: {
        code,
        discountPercent: 10,
        isFlat: false,
        usedCount: 0,
        minOrderAmountPaise: 0,
      },
    });
    try {
      process.env.PAYMENT_SIM_OUTCOME = "success";
      const order = await createOrder({
        userId: "promo-pay",
        eventId: eventAId,
        lines: [{ tierId: tierA2Id, quantity: 2 }],
      });
      await updateAttendees(order.id, [
        { ticketId: order.tickets[0].id, name: "A", email: "a@test.dev" },
        { ticketId: order.tickets[1].id, name: "B", email: "b@test.dev" },
      ]);
      const withPromo = await applyPromoToOrder(order.id, code);
      expect(withPromo.discountPaise).toBeGreaterThan(0);
      const paid = await payOrder(order.id);
      expect(paid.status).toBe("paid");
      expect(paid.discountPaise).toBe(withPromo.discountPaise);
      expect(paid.totalPaise).toBeLessThan(paid.subtotalPaise + paid.gstPaise);
    } finally {
      await prisma.promoCode.deleteMany({ where: { code } });
    }
  });

  it("last active ticket cancelled sets order status to cancelled (no remaining active tickets)", async () => {
    const uid = "last-cancel-user";
    const order = await createOrder({
      userId: uid,
      eventId: eventAId,
      lines: [{ tierId: tierA2Id, quantity: 1 }],
    });
    await updateAttendees(order.id, [
      {
        ticketId: order.tickets[0].id,
        name: "Only",
        email: "only@test.dev",
      },
    ]);
    process.env.PAYMENT_SIM_OUTCOME = "success";
    await payOrder(order.id);

    await cancelTicket(order.id, order.tickets[0].id, uid);

    const after = await getOrder(order.id, uid);
    expect(after!.status).toBe("cancelled");
    expect(after!.tickets.every((t) => t.status === "cancelled")).toBe(true);
  });

  it("expired order before pay with promo applied does not increment promo usedCount", async () => {
    const code = `EXPIRE_${randomUUID().slice(0, 8)}`.toUpperCase();
    const promo = await prisma.promoCode.create({
      data: {
        code,
        discountPercent: 10,
        isFlat: false,
        usedCount: 0,
        minOrderAmountPaise: 0,
      },
    });
    const uid = "expire-promo-user";
    let orderId: string | undefined;
    try {
      const order = await createOrder({
        userId: uid,
        eventId: eventAId,
        lines: [{ tierId: tierA2Id, quantity: 1 }],
      });
      orderId = order.id;
      await applyPromoToOrder(order.id, code);

      const linked = await prisma.order.findUnique({
        where: { id: order.id },
        select: { status: true, promoCodeId: true, discountPaise: true },
      });
      expect(linked?.promoCodeId).toBe(promo.id);
      expect(linked?.discountPaise).toBeGreaterThan(0);

      expect(
        (await prisma.promoCode.findUnique({ where: { id: promo.id } }))?.usedCount
      ).toBe(0);

      await prisma.order.update({
        where: { id: order.id },
        data: { expiresAt: new Date(Date.now() - 1000) },
      });
      await expireStaleOrders();

      const expired = await prisma.order.findUnique({ where: { id: order.id } });
      expect(expired?.status).toBe("expired");

      expect(
        (await prisma.promoCode.findUnique({ where: { id: promo.id } }))?.usedCount
      ).toBe(0);
    } finally {
      if (orderId) {
        await prisma.orderTicket.deleteMany({ where: { orderId } });
        await prisma.order.deleteMany({ where: { id: orderId } });
      }
      await prisma.promoCode.deleteMany({ where: { code } });
    }
  });

  it("HTTP GET /api/events/:id returns tiers with live pricing fields", async () => {
    const res = await request(httpApp).get(`/api/events/${eventAId}`);
    expect(res.status).toBe(200);
    expect(res.body.event.title).toBe("Integration event A");
    expect(res.body.event.currency).toBe("INR");
    expect(Array.isArray(res.body.event.tiers)).toBe(true);
    expect(res.body.event.tiers.length).toBeGreaterThanOrEqual(4);
    const group = res.body.event.tiers.find(
      (x: { name: string }) => x.name === "Group"
    );
    expect(group.currentUnitPricePaise).toBeGreaterThan(0);
    expect(group.thresholdHint).toBeDefined();
  });

  it("HTTP POST /api/orders returns 201 with gstRate string on nested event", async () => {
    const res = await request(httpApp).post("/api/orders").send({
      userId: "http-user",
      eventId: eventAId,
      lines: [{ tierId: tierA2Id, quantity: 1 }],
    });
    expect(res.status).toBe(201);
    expect(res.body.order.tickets).toHaveLength(1);
    expect(res.body.order.tickets[0].unitPriceLockedPaise).toBeGreaterThan(0);
    expect(res.body.order.event.gstRate).toBe("0.18");
    expect(res.body.order.event.currency).toBe("INR");
    await expireOrder(res.body.order.id);
  });

  it("HTTP POST /api/orders/promo-preview returns ok for valid code", async () => {
    const code = `HTTP_${randomUUID().slice(0, 8)}`.toUpperCase();
    await prisma.promoCode.create({
      data: {
        code,
        discountPercent: 10,
        isFlat: false,
        usedCount: 0,
        minOrderAmountPaise: 0,
      },
    });
    try {
      const res = await request(httpApp).post("/api/orders/promo-preview").send({
        eventId: eventAId,
        code,
        lines: [{ tierId: tierA2Id, quantity: 1 }],
      });
      expect(res.status).toBe(200);
      expect(res.body.ok).toBe(true);
      expect(res.body.discountPaise).toBeGreaterThan(0);
    } finally {
      await prisma.promoCode.deleteMany({ where: { code } });
    }
  });
});
