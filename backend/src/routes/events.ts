import { Router } from "express";
import { prisma } from "../prisma.js";
import { computeDynamicUnitPricePaise, formatThresholdHint } from "../lib/pricing.js";
import {
  countReservedTickets,
  countSoldTickets,
} from "../lib/inventory.js";
import { expireStaleOrders } from "../lib/expire.js";

export const eventsRouter = Router();

eventsRouter.get("/", async (_req, res, next) => {
  try {
    await expireStaleOrders();
    const events = await prisma.event.findMany({
      include: { host: true, tiers: { orderBy: { sort: "asc" } } },
    });
    res.json({ events });
  } catch (e) {
    next(e);
  }
});

eventsRouter.get("/:id", async (req, res, next) => {
  try {
    await expireStaleOrders();
    const event = await prisma.event.findUnique({
      where: { id: req.params.id },
      include: { host: true, tiers: { orderBy: { sort: "asc" } } },
    });
    if (!event) {
      res.status(404).json({ error: "Event not found." });
      return;
    }

    const tiers = await Promise.all(
      event.tiers.map(async (tier) => {
        const sold = await countSoldTickets(prisma, tier.id);
        const reserved = await countReservedTickets(prisma, tier.id);
        const currentUnitPricePaise = computeDynamicUnitPricePaise(
          tier,
          sold,
          reserved
        );
        const pct =
          tier.capacity > 0 ? ((sold + reserved) / tier.capacity) * 100 : 0;
        const available = tier.capacity - sold - reserved;
        return {
          ...tier,
          soldCount: sold,
          reservedCount: reserved,
          percentSoldCommitted: pct,
          available,
          currentUnitPricePaise,
          thresholdHint: formatThresholdHint(tier),
        };
      })
    );

    res.json({
      event: {
        ...event,
        gstRate: event.gstRate.toString(),
        tiers,
      },
    });
  } catch (e) {
    next(e);
  }
});
