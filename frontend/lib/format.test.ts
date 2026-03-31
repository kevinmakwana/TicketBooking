import { describe, expect, it } from "vitest";
import { formatMoney, formatOrderHoldCountdown } from "./format";

describe("formatMoney", () => {
  it("returns em dash for non-finite values (avoids ₹NaN when API data is missing)", () => {
    expect(formatMoney(NaN)).toBe("—");
    expect(formatMoney(Number.POSITIVE_INFINITY)).toBe("—");
  });

  it("formats paise as INR without NaN", () => {
    expect(formatMoney(100)).not.toMatch(/NaN/);
    expect(formatMoney(100)).toMatch(/₹/);
  });
});

describe("formatOrderHoldCountdown", () => {
  it("formats minutes and seconds", () => {
    expect(formatOrderHoldCountdown(10 * 60 * 1000 + 45 * 1000)).toBe("10:45");
  });

  it("pads seconds", () => {
    expect(formatOrderHoldCountdown(2 * 60 * 1000 + 5 * 1000)).toBe("2:05");
  });

  it("returns Expired when time is up", () => {
    expect(formatOrderHoldCountdown(0)).toBe("Expired");
    expect(formatOrderHoldCountdown(-1)).toBe("Expired");
  });
});
