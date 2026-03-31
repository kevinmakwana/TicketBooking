import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { OrderDetailClient } from "./order-detail";

vi.mock("@/lib/api", () => ({
  apiSend: vi.fn(),
  apiGet: vi.fn(),
}));

import { apiSend, apiGet } from "@/lib/api";

const mockOrder = {
  id: "00000000-0000-0000-0000-0000000000aa",
  status: "paid",
  subtotalPaise: 10_000,
  discountPaise: 0,
  gstPaise: 1800,
  totalPaise: 11_800,
  totalRefundedPaise: 0,
  netRetainedPaise: 11_800,
  event: { title: "Test event", gstRate: "0.18" },
  tickets: [
    {
      id: "00000000-0000-0000-0000-0000000000bb",
      status: "active",
      unitPriceLockedPaise: 5000,
      netLinePaise: 5000,
      gstSharePaise: 900,
      refundPaise: null as number | null,
      attendeeName: "Alex",
      attendeeEmail: "alex@test.dev",
      tier: { name: "General" },
    },
  ],
};

describe("OrderDetailClient", () => {
  beforeEach(() => {
    vi.mocked(apiSend).mockReset();
    vi.mocked(apiGet).mockReset();
  });

  it("submits cancel for an active ticket and refreshes order", async () => {
    vi.mocked(apiSend).mockResolvedValue({
      ticket: { refundPaise: 5900 },
    });
    vi.mocked(apiGet).mockResolvedValue({
      order: {
        ...mockOrder,
        tickets: [
          {
            ...mockOrder.tickets[0],
            status: "cancelled",
            refundPaise: 5900,
          },
        ],
      },
    });

    render(<OrderDetailClient order={mockOrder} userId="u1" />);

    fireEvent.click(
      screen.getByRole("button", { name: /cancel this ticket/i })
    );

    await waitFor(() => {
      expect(apiSend).toHaveBeenCalledWith(
        expect.stringContaining("/tickets/00000000-0000-0000-0000-0000000000bb/cancel"),
        "POST",
        {}
      );
    });
    await waitFor(() => {
      expect(apiGet).toHaveBeenCalled();
    });
  });
});
