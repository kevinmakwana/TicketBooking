import { describe, it, expect } from "vitest";
import {
  allocateDiscountPaise,
  allocateGstPaise,
  computeOrderMoney,
} from "./orderTotals.js";

describe("allocateDiscountPaise", () => {
  it("positive: allocates full discount across weights and sums exactly", () => {
    const out = allocateDiscountPaise([3000, 7000], 1000);
    expect(out.reduce((a, b) => a + b, 0)).toBe(1000);
  });

  it("negative: empty weights returns empty array", () => {
    expect(allocateDiscountPaise([], 100)).toEqual([]);
  });
});

describe("allocateGstPaise", () => {
  it("positive: GST shares sum to gst total", () => {
    const nets = [5000, 5000];
    const shares = allocateGstPaise(nets, 1800);
    expect(shares.reduce((a, b) => a + b, 0)).toBe(1800);
  });
});

describe("computeOrderMoney", () => {
  it("positive: 18% GST on taxable after discount", () => {
    const m = computeOrderMoney({
      gstRate: 0.18,
      unitPricesPaise: [5000, 5000],
      discountPaise: 0,
    });
    expect(m.subtotalPaise).toBe(10_000);
    expect(m.taxablePaise).toBe(10_000);
    expect(m.gstPaise).toBe(1800);
    expect(m.totalPaise).toBe(11_800);
    expect(m.perTicket.reduce((s, p) => s + p.gstSharePaise, 0)).toBe(1800);
  });

  it("positive: discount capped at subtotal", () => {
    const m = computeOrderMoney({
      gstRate: 0.18,
      unitPricesPaise: [1000],
      discountPaise: 5000,
    });
    expect(m.discountPaise).toBe(1000);
    expect(m.taxablePaise).toBe(0);
    expect(m.gstPaise).toBe(0);
  });

  it("negative: empty basket yields zeros except structure", () => {
    const m = computeOrderMoney({
      gstRate: 0.18,
      unitPricesPaise: [],
      discountPaise: 0,
    });
    expect(m.subtotalPaise).toBe(0);
    expect(m.totalPaise).toBe(0);
    expect(m.perTicket).toEqual([]);
  });

  it("mixed tiers: discount and GST split proportionally across lines", () => {
    const m = computeOrderMoney({
      gstRate: 0.18,
      unitPricesPaise: [5000, 15_000],
      discountPaise: 2000,
    });
    expect(m.discountPaise).toBe(2000);
    expect(m.perTicket[0].allocatedDiscountPaise + m.perTicket[1].allocatedDiscountPaise).toBe(
      2000
    );
    expect(m.perTicket.reduce((s, p) => s + p.gstSharePaise, 0)).toBe(m.gstPaise);
    expect(m.perTicket.reduce((s, p) => s + p.netLinePaise, 0)).toBe(m.taxablePaise);
  });
});
