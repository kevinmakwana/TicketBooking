import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  countSoldTickets,
  countReservedTickets,
  getTierInventorySnapshot,
} from "./inventory.js";

/** Minimal mock transaction client for inventory helpers. */
function mkTx() {
  return {
    orderTicket: { count: vi.fn() },
    ticketTier: { findUniqueOrThrow: vi.fn() },
  };
}

describe("countSoldTickets", () => {
  it("queries active tickets on paid orders only", async () => {
    const tx = mkTx();
    vi.mocked(tx.orderTicket.count).mockResolvedValue(3);
    await expect(countSoldTickets(tx as never, "tier-a")).resolves.toBe(3);
    expect(tx.orderTicket.count).toHaveBeenCalledWith({
      where: {
        tierId: "tier-a",
        status: "active",
        order: { status: "paid" },
      },
    });
  });
});

describe("countReservedTickets", () => {
  it("queries reserved tickets on unexpired pending_payment orders", async () => {
    const tx = mkTx();
    vi.mocked(tx.orderTicket.count).mockResolvedValue(2);
    await countReservedTickets(tx as never, "tier-b");
    expect(tx.orderTicket.count).toHaveBeenCalledWith({
      where: {
        tierId: "tier-b",
        status: "reserved",
        order: {
          status: "pending_payment",
          expiresAt: { gt: expect.any(Date) },
        },
      },
    });
  });
});

describe("getTierInventorySnapshot", () => {
  const baseTier = {
    id: "t1",
    name: "General",
    sort: 0,
    eventId: "e1",
    basePricePaise: 10_000,
    capacity: 100,
    threshold1Pct: 70,
    bump1Pct: 10,
    threshold2Pct: 90,
    bump2Pct: 10,
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("aggregates sold, reserved, availability, and dynamic price", async () => {
    const tx = mkTx();
    vi.mocked(tx.ticketTier.findUniqueOrThrow).mockResolvedValue(baseTier as never);
    vi.mocked(tx.orderTicket.count)
      .mockResolvedValueOnce(70)
      .mockResolvedValueOnce(1);

    const snap = await getTierInventorySnapshot(tx as never, "t1");

    expect(snap.sold).toBe(70);
    expect(snap.reserved).toBe(1);
    expect(snap.available).toBe(29);
    expect(snap.percentSoldCommitted).toBe(71);
    expect(snap.currentUnitPricePaise).toBe(11_000);
  });

  it("zero capacity tier still returns snapshot without throwing", async () => {
    const tx = mkTx();
    const zeroCap = { ...baseTier, capacity: 0 };
    vi.mocked(tx.ticketTier.findUniqueOrThrow).mockResolvedValue(zeroCap as never);
    vi.mocked(tx.orderTicket.count).mockResolvedValue(0);

    const snap = await getTierInventorySnapshot(tx as never, "t1");

    expect(snap.available).toBe(0);
    expect(snap.percentSoldCommitted).toBe(0);
  });
});
