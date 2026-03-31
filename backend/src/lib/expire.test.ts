import { beforeEach, describe, expect, it, vi } from "vitest";

const { orderUpdateMany, ticketUpdateMany } = vi.hoisted(() => ({
  orderUpdateMany: vi.fn(),
  ticketUpdateMany: vi.fn(),
}));

vi.mock("../prisma.js", () => ({
  prisma: {
    order: { updateMany: orderUpdateMany },
    orderTicket: { updateMany: ticketUpdateMany },
  },
}));

import { expireStaleOrders } from "./expire.js";

describe("expireStaleOrders", () => {
  beforeEach(() => {
    orderUpdateMany.mockReset();
    ticketUpdateMany.mockReset();
  });

  it("returns 0 and does not touch tickets when nothing expired", async () => {
    orderUpdateMany.mockResolvedValue({ count: 0 });
    await expect(expireStaleOrders()).resolves.toBe(0);
    expect(ticketUpdateMany).not.toHaveBeenCalled();
    expect(orderUpdateMany).toHaveBeenCalledTimes(1);
    expect(orderUpdateMany.mock.calls[0][0]).toMatchObject({
      where: { status: "pending_payment" },
      data: { status: "expired" },
    });
  });

  it("cancels reserved tickets when at least one order expired", async () => {
    orderUpdateMany.mockResolvedValue({ count: 1 });
    await expect(expireStaleOrders()).resolves.toBe(1);
    expect(ticketUpdateMany).toHaveBeenCalledWith({
      where: {
        status: "reserved",
        order: { status: "expired" },
      },
      data: { status: "cancelled" },
    });
  });
});
