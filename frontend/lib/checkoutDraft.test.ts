import { describe, expect, it } from "vitest";
import { mergeDraftAttendees } from "./checkoutDraft";

describe("mergeDraftAttendees", () => {
  const base = {
    id: "ord1",
    tickets: [
      {
        id: "t1",
        attendeeName: null as string | null,
        attendeeEmail: null as string | null,
      },
      {
        id: "t2",
        attendeeName: "Server" as string | null,
        attendeeEmail: "s@test.dev" as string | null,
      },
    ],
  };

  it("returns same object when draft missing or empty", () => {
    expect(mergeDraftAttendees(base, undefined)).toBe(base);
    expect(mergeDraftAttendees(base, {})).toEqual(base);
  });

  it("fills name and email from draft when non-empty", () => {
    const out = mergeDraftAttendees(base, {
      t1: { name: "Alice", email: "a@test.dev" },
    });
    expect(out.tickets[0].attendeeName).toBe("Alice");
    expect(out.tickets[0].attendeeEmail).toBe("a@test.dev");
    expect(out.tickets[1].attendeeName).toBe("Server");
  });

  it("keeps server values when draft fields are whitespace-only", () => {
    const out = mergeDraftAttendees(base, {
      t2: { name: "   ", email: "" },
    });
    expect(out.tickets[1].attendeeName).toBe("Server");
    expect(out.tickets[1].attendeeEmail).toBe("s@test.dev");
  });
});
