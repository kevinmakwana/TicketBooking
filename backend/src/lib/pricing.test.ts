import { describe, it, expect } from "vitest";
import {
  computeDynamicUnitPricePaise,
  formatThresholdHint,
} from "./pricing.js";

const tier = {
  basePricePaise: 10_000,
  capacity: 100,
  threshold1Pct: 70,
  bump1Pct: 10,
  threshold2Pct: 90,
  bump2Pct: 10,
};

describe("computeDynamicUnitPricePaise", () => {
  it("positive: base price when committed pct is at or below first threshold", () => {
    expect(computeDynamicUnitPricePaise(tier, 69, 0)).toBe(10_000);
    expect(computeDynamicUnitPricePaise(tier, 70, 0)).toBe(10_000);
  });

  it("positive: first bump when pct is strictly above threshold1", () => {
    expect(computeDynamicUnitPricePaise(tier, 71, 0)).toBe(11_000);
  });

  it("positive: first bump uses sold + reserved in committed pct", () => {
    expect(computeDynamicUnitPricePaise(tier, 50, 21)).toBe(11_000);
  });

  it("positive: second bump when pct is strictly above threshold2 (compounds)", () => {
    expect(computeDynamicUnitPricePaise(tier, 91, 0)).toBe(12_100);
  });

  it("negative: capacity zero returns base price without throwing", () => {
    const zeroCap = { ...tier, capacity: 0 };
    expect(computeDynamicUnitPricePaise(zeroCap, 0, 0)).toBe(10_000);
  });

  it("negative: oversubscribed counts still compute (caller should enforce availability)", () => {
    expect(computeDynamicUnitPricePaise(tier, 100, 5)).toBeGreaterThan(0);
  });

  it("edge: exactly at threshold2Pct — second bump not applied (strictly greater)", () => {
    // 90 of 100 = 90% → not > 90, so only first bump when > 70
    expect(computeDynamicUnitPricePaise(tier, 90, 0)).toBe(11_000);
  });

  it("custom thresholds: different tier config still bumps in order", () => {
    const custom = {
      ...tier,
      threshold1Pct: 50,
      threshold2Pct: 80,
      bump1Pct: 20,
      bump2Pct: 5,
    };
    expect(computeDynamicUnitPricePaise(custom, 50, 0)).toBe(10_000);
    expect(computeDynamicUnitPricePaise(custom, 51, 0)).toBe(12_000);
    expect(computeDynamicUnitPricePaise(custom, 80, 0)).toBe(12_000);
    expect(computeDynamicUnitPricePaise(custom, 81, 0)).toBe(12_600);
  });
});

describe("formatThresholdHint", () => {
  it("includes tier thresholds and bumps", () => {
    const h = formatThresholdHint(tier);
    expect(h).toContain("70");
    expect(h).toContain("90");
    expect(h).toContain("10");
  });
});
