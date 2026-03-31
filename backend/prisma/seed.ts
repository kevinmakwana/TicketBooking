import "dotenv/config";
import {
  PrismaClient,
  OrderStatus,
  OrderTicketStatus,
} from "../src/generated/prisma/client.js";

const prisma = new PrismaClient();

async function main() {
  await prisma.orderTicket.deleteMany();
  await prisma.order.deleteMany();
  await prisma.promoCodeTier.deleteMany();
  await prisma.promoCode.deleteMany();
  await prisma.ticketTier.deleteMany();
  await prisma.event.deleteMany();
  await prisma.host.deleteMany();

  const host = await prisma.host.create({
    data: { name: "Acme Events Host" },
  });

  const futureCutoff = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000);

  const low = await prisma.event.create({
    data: {
      hostId: host.id,
      title: "Demo: Almost at 70% (dynamic bump next)",
      gstRate: 0.18,
      cancellationCutoffAt: futureCutoff,
      cancellationFeeFlatPaise: 200,
      cancellationFeePercent: 5,
      tiers: {
        create: [
          {
            name: "General",
            sort: 0,
            basePricePaise: 5000,
            capacity: 100,
            threshold1Pct: 70,
            bump1Pct: 10,
            threshold2Pct: 90,
            bump2Pct: 10,
          },
          {
            name: "VIP",
            sort: 1,
            basePricePaise: 12000,
            capacity: 50,
            threshold1Pct: 70,
            bump1Pct: 10,
            threshold2Pct: 90,
            bump2Pct: 15,
          },
          {
            name: "Backstage",
            sort: 2,
            basePricePaise: 25000,
            capacity: 20,
            threshold1Pct: 70,
            bump1Pct: 10,
            threshold2Pct: 90,
            bump2Pct: 10,
          },
        ],
      },
    },
    include: { tiers: true },
  });

  const mid = await prisma.event.create({
    data: {
      hostId: host.id,
      title: "Demo: Past 70% tier (first bump active)",
      gstRate: 0.18,
      cancellationCutoffAt: futureCutoff,
      cancellationFeeFlatPaise: 0,
      cancellationFeePercent: 10,
      tiers: {
        create: [
          {
            name: "General",
            sort: 0,
            basePricePaise: 5000,
            capacity: 100,
            threshold1Pct: 70,
            bump1Pct: 10,
            threshold2Pct: 90,
            bump2Pct: 10,
          },
          {
            name: "VIP",
            sort: 1,
            basePricePaise: 12000,
            capacity: 50,
            threshold1Pct: 70,
            bump1Pct: 10,
            threshold2Pct: 90,
            bump2Pct: 15,
          },
          {
            name: "Backstage",
            sort: 2,
            basePricePaise: 25000,
            capacity: 20,
            threshold1Pct: 70,
            bump1Pct: 10,
            threshold2Pct: 90,
            bump2Pct: 10,
          },
        ],
      },
    },
    include: { tiers: true },
  });

  const high = await prisma.event.create({
    data: {
      hostId: host.id,
      title: "Demo: Past 90% (second bump active)",
      gstRate: 0.18,
      cancellationCutoffAt: futureCutoff,
      cancellationFeeFlatPaise: 0,
      cancellationFeePercent: 10,
      tiers: {
        create: [
          {
            name: "General",
            sort: 0,
            basePricePaise: 5000,
            capacity: 100,
            threshold1Pct: 70,
            bump1Pct: 10,
            threshold2Pct: 90,
            bump2Pct: 10,
          },
          {
            name: "VIP",
            sort: 1,
            basePricePaise: 12000,
            capacity: 50,
            threshold1Pct: 70,
            bump1Pct: 10,
            threshold2Pct: 90,
            bump2Pct: 15,
          },
          {
            name: "Backstage",
            sort: 2,
            basePricePaise: 25000,
            capacity: 20,
            threshold1Pct: 70,
            bump1Pct: 10,
            threshold2Pct: 90,
            bump2Pct: 10,
          },
        ],
      },
    },
    include: { tiers: true },
  });

  const gTiers = (e: typeof low) => e.tiers.filter((t) => t.name === "General");
  const vipTiers = (e: typeof low) => e.tiers.filter((t) => t.name === "VIP");

  // ~69% sold on General for first event (no bump yet)
  const g1 = gTiers(low)[0];
  const sold69 = 69;
  for (let i = 0; i < sold69; i++) {
    const o = await prisma.order.create({
      data: {
        userId: "seed-user",
        eventId: low.id,
        status: OrderStatus.paid,
        subtotalPaise: g1.basePricePaise,
        discountPaise: 0,
        taxablePaise: g1.basePricePaise,
        gstPaise: Math.round(g1.basePricePaise * 0.18),
        totalPaise: g1.basePricePaise + Math.round(g1.basePricePaise * 0.18),
        expiresAt: new Date(),
        paidAt: new Date(),
      },
    });
    await prisma.orderTicket.create({
      data: {
        orderId: o.id,
        tierId: g1.id,
        status: OrderTicketStatus.active,
        unitPriceLockedPaise: g1.basePricePaise,
        allocatedDiscountPaise: 0,
        netLinePaise: g1.basePricePaise,
        gstSharePaise: Math.round(g1.basePricePaise * 0.18),
        attendeeName: `Seed ${i}`,
        attendeeEmail: `seed${i}@example.com`,
      },
    });
  }

  // 75% sold on General for mid event (first bump)
  const g2 = gTiers(mid)[0];
  const sold75 = 75;
  for (let i = 0; i < sold75; i++) {
    const o = await prisma.order.create({
      data: {
        userId: "seed-user",
        eventId: mid.id,
        status: OrderStatus.paid,
        subtotalPaise: g2.basePricePaise,
        discountPaise: 0,
        taxablePaise: g2.basePricePaise,
        gstPaise: Math.round(g2.basePricePaise * 0.18),
        totalPaise: g2.basePricePaise + Math.round(g2.basePricePaise * 0.18),
        expiresAt: new Date(),
        paidAt: new Date(),
      },
    });
    await prisma.orderTicket.create({
      data: {
        orderId: o.id,
        tierId: g2.id,
        status: OrderTicketStatus.active,
        unitPriceLockedPaise: g2.basePricePaise,
        allocatedDiscountPaise: 0,
        netLinePaise: g2.basePricePaise,
        gstSharePaise: Math.round(g2.basePricePaise * 0.18),
        attendeeName: `Seed ${i}`,
        attendeeEmail: `seed${i}@example.com`,
      },
    });
  }

  // 92% sold on VIP for high event (second bump)
  const v3 = vipTiers(high)[0];
  const sold92 = 46;
  for (let i = 0; i < sold92; i++) {
    const o = await prisma.order.create({
      data: {
        userId: "seed-user",
        eventId: high.id,
        status: OrderStatus.paid,
        subtotalPaise: v3.basePricePaise,
        discountPaise: 0,
        taxablePaise: v3.basePricePaise,
        gstPaise: Math.round(v3.basePricePaise * 0.18),
        totalPaise: v3.basePricePaise + Math.round(v3.basePricePaise * 0.18),
        expiresAt: new Date(),
        paidAt: new Date(),
      },
    });
    await prisma.orderTicket.create({
      data: {
        orderId: o.id,
        tierId: v3.id,
        status: OrderTicketStatus.active,
        unitPriceLockedPaise: v3.basePricePaise,
        allocatedDiscountPaise: 0,
        netLinePaise: v3.basePricePaise,
        gstSharePaise: Math.round(v3.basePricePaise * 0.18),
        attendeeName: `Seed ${i}`,
        attendeeEmail: `seed${i}@example.com`,
      },
    });
  }

  const vipMid = vipTiers(mid)[0];
  const p1 = await prisma.promoCode.create({
    data: {
      code: "VIP10",
      description: "10% off VIP tier only",
      discountPercent: 10,
      isFlat: false,
      maxUses: 100,
      minOrderAmountPaise: 0,
      validFrom: new Date(Date.now() - 86400000),
      validTo: null,
      tierRestrictions: { create: [{ tierId: vipMid.id }] },
    },
  });

  await prisma.promoCode.create({
    data: {
      code: "SAVE500",
      description: "Flat ₹50 off eligible subtotal (min order)",
      discountFlatPaise: 5000,
      isFlat: true,
      maxUses: 50,
      minOrderAmountPaise: 10000,
      validFrom: new Date(Date.now() - 86400000),
      validTo: null,
    },
  });

  await prisma.promoCode.create({
    data: {
      code: "EARLY15",
      description: "15% off eligible lines",
      discountPercent: 15,
      isFlat: false,
      maxUses: 1000,
      minOrderAmountPaise: 0,
      validFrom: new Date(Date.now() - 86400000),
      validTo: null,
    },
  });

  console.log("Seed done.", {
    events: [low.id, mid.id, high.id],
    promoVIP: p1.code,
  });
}

main()
  .then(() => prisma.$disconnect())
  .catch((e) => {
    console.error(e);
    prisma.$disconnect();
    process.exit(1);
  });
