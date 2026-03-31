import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CheckoutClient, type EventPayload } from "./checkout-client";

vi.mock("@/lib/api", () => ({
  apiGet: vi.fn(),
  apiSend: vi.fn(),
}));

vi.mock("@/lib/lastOrder", () => ({
  saveLastOrderToSession: vi.fn(),
}));

vi.mock("next/link", () => ({
  default: ({
    children,
    href,
  }: {
    children: React.ReactNode;
    href: string;
  }) => <a href={href}>{children}</a>,
}));

import { apiGet, apiSend } from "@/lib/api";

const tier1 = {
  id: "10000000-0000-0000-0000-0000000000aa",
  name: "General",
  basePricePaise: 5000,
  capacity: 100,
  threshold1Pct: 70,
  bump1Pct: 10,
  threshold2Pct: 90,
  bump2Pct: 10,
  currentUnitPricePaise: 5000,
  percentSoldCommitted: 40,
  available: 60,
  thresholdHint: "Price increases at >70%…",
};

const initialPayload: EventPayload = {
  event: {
    id: "20000000-0000-0000-0000-0000000000bb",
    title: "Test Event",
    gstRate: "0.18",
    currency: "INR",
    tiers: [tier1],
  },
};

function pendingOrder() {
  return {
    id: "30000000-0000-0000-0000-0000000000cc",
    status: "pending_payment",
    subtotalPaise: 5000,
    discountPaise: 0,
    taxablePaise: 5000,
    gstPaise: 900,
    totalPaise: 5900,
    expiresAt: new Date(Date.now() + 600_000).toISOString(),
    eventId: initialPayload.event.id,
    event: { id: initialPayload.event.id },
    tickets: [
      {
        id: "40000000-0000-0000-0000-0000000000dd",
        tierId: tier1.id,
        status: "reserved",
        unitPriceLockedPaise: 5000,
        allocatedDiscountPaise: 0,
        netLinePaise: 5000,
        gstSharePaise: 900,
        attendeeName: null as string | null,
        attendeeEmail: null as string | null,
        tier: { name: "General" },
      },
    ],
  };
}

describe("CheckoutClient", () => {
  beforeEach(() => {
    vi.mocked(apiSend).mockReset();
    vi.mocked(apiGet).mockResolvedValue(initialPayload);
    try {
      sessionStorage.clear();
    } catch {
      /* jsdom */
    }
  });

  async function waitForSelectionStep() {
    await waitFor(
      () => {
        expect(screen.getByText(/^General$/)).toBeInTheDocument();
      },
      { timeout: 4000 }
    );
  }

  it("shows live tier thresholds and committed %", async () => {
    render(<CheckoutClient initial={initialPayload} />);
    await waitForSelectionStep();
    expect(
      screen.getAllByText(/Price increases at >70%/i).length
    ).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/40\.0% committed/)).toBeInTheDocument();
  });

  it("start checkout POSTs cart lines and shows order hold countdown", async () => {
    vi.mocked(apiSend).mockResolvedValue({ order: pendingOrder() });

    render(<CheckoutClient initial={initialPayload} />);
    await waitForSelectionStep();

    fireEvent.click(screen.getByRole("button", { name: "+" }));
    fireEvent.click(
      screen.getByRole("button", {
        name: /Start checkout \(locks prices for 10 min\)/i,
      })
    );

    await waitFor(() => {
      expect(apiSend).toHaveBeenCalledWith(
        "/api/orders",
        "POST",
        expect.objectContaining({
          userId: "demo-user",
          eventId: initialPayload.event.id,
          lines: [{ tierId: tier1.id, quantity: 1 }],
        })
      );
    });

    expect(screen.getByText(/Order hold/i)).toBeInTheDocument();
    expect(screen.getByText(/Expires in/i)).toBeInTheDocument();
  });

  it("pay retries after simulated decline then succeeds", async () => {
    const order = pendingOrder();
    let payCalls = 0;
    vi.mocked(apiSend).mockImplementation(async (path, method) => {
      if (path === "/api/orders" && method === "POST") {
        return { order };
      }
      if (typeof path === "string" && path.includes("/attendees") && method === "PATCH") {
        return {
          order: {
            ...order,
            tickets: order.tickets.map((t) => ({
              ...t,
              attendeeName: "Alice",
              attendeeEmail: "alice@test.dev",
            })),
          },
        };
      }
      if (path === "/api/orders/promo-preview" && method === "POST") {
        return {
          ok: true,
          discountPaise: 0,
          eligibleSubtotalPaise: 5000,
          message: "",
          lineDetails: [],
        };
      }
      if (typeof path === "string" && path.includes("/pay") && method === "POST") {
        payCalls += 1;
        if (payCalls === 1) {
          throw new Error("Payment declined (simulated). Try again.");
        }
        return {
          order: {
            ...order,
            status: "paid",
            tickets: order.tickets.map((t) => ({
              ...t,
              attendeeName: "Alice",
              attendeeEmail: "alice@test.dev",
            })),
          },
        };
      }
      return {};
    });

    render(<CheckoutClient initial={initialPayload} />);
    await waitForSelectionStep();

    fireEvent.click(screen.getByRole("button", { name: "+" }));
    fireEvent.click(
      screen.getByRole("button", {
        name: /Start checkout \(locks prices for 10 min\)/i,
      })
    );

    await screen.findByRole("button", { name: /Pay \(simulated/i });

    fireEvent.change(screen.getByPlaceholderText("Full name"), {
      target: { value: "Alice" },
    });
    fireEvent.change(screen.getByPlaceholderText("Email"), {
      target: { value: "alice@test.dev" },
    });

    const payBtn = screen.getByRole("button", { name: /Pay \(simulated/i });
    fireEvent.click(payBtn);

    await waitFor(() => {
      expect(screen.getByText(/Payment declined/i)).toBeInTheDocument();
    });

    fireEvent.click(payBtn);

    await waitFor(() => {
      expect(screen.getByText(/Payment successful/i)).toBeInTheDocument();
    });
    expect(payCalls).toBe(2);
  });

  it("apply promo calls POST /promo with code", async () => {
    const order = pendingOrder();
    const withPromo = {
      ...order,
      discountPaise: 500,
      subtotalPaise: 5000,
      totalPaise: 5400,
      tickets: order.tickets.map((t) => ({
        ...t,
        allocatedDiscountPaise: 500,
        netLinePaise: 4500,
        gstSharePaise: 810,
      })),
    };
    vi.mocked(apiSend).mockImplementation(async (path, method) => {
      if (path === "/api/orders" && method === "POST") {
        return { order };
      }
      if (path === "/api/orders/promo-preview" && method === "POST") {
        return {
          ok: true,
          discountPaise: 500,
          eligibleSubtotalPaise: 4500,
          message: "ok",
          lineDetails: [],
        };
      }
      if (path === `/api/orders/${order.id}/promo` && method === "POST") {
        return { order: withPromo };
      }
      return {};
    });

    render(<CheckoutClient initial={initialPayload} />);
    await waitForSelectionStep();

    fireEvent.click(screen.getByRole("button", { name: "+" }));
    fireEvent.click(
      screen.getByRole("button", {
        name: /Start checkout \(locks prices for 10 min\)/i,
      })
    );

    const promoInput = await screen.findByPlaceholderText(/^EARLY15$/);
    fireEvent.change(promoInput, {
      target: { value: "SAVE10" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^Apply$/i }));

    await waitFor(() => {
      expect(apiSend).toHaveBeenCalledWith(
        `/api/orders/${order.id}/promo`,
        "POST",
        { code: "SAVE10" }
      );
    });
  });
});
