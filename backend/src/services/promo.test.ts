import { describe, it, expect } from "vitest";
import type { PromoCode, PromoCodeTier } from "../generated/prisma/client.js";
import {
  assertPromoUsable,
  buildPromoLineDetails,
  computePromoDiscount,
} from "./promo.js";

function mkPromo(
  overrides: Partial<PromoCode> & {
    tierRestrictions?: PromoCodeTier[];
  } = {}
): PromoCode & { tierRestrictions: PromoCodeTier[] } {
  return {
    id: "00000000-0000-0000-0000-000000000001",
    code: "TEST",
    description: null,
    discountPercent: 10,
    discountFlatPaise: null,
    isFlat: false,
    maxUses: null,
    usedCount: 0,
    minOrderAmountPaise: 0,
    validFrom: null,
    validTo: null,
    tierRestrictions: [],
    ...overrides,
  } as PromoCode & { tierRestrictions: PromoCodeTier[] };
}

describe("assertPromoUsable", () => {
  it("positive: promo within window and uses remaining", () => {
    const now = new Date("2026-01-15T12:00:00Z");
    const p = mkPromo({
      validFrom: new Date("2026-01-01T00:00:00Z"),
      validTo: new Date("2026-12-31T00:00:00Z"),
      maxUses: 5,
      usedCount: 2,
    });
    expect(() => assertPromoUsable(p, now)).not.toThrow();
  });

  it("negative: throws when usage limit reached", () => {
    const p = mkPromo({ maxUses: 1, usedCount: 1 });
    expect(() => assertPromoUsable(p, new Date())).toThrow(/usage limit/i);
  });

  it("negative: throws when not yet valid", () => {
    const p = mkPromo({ validFrom: new Date("2099-01-01T00:00:00Z") });
    expect(() => assertPromoUsable(p, new Date("2026-01-01T00:00:00Z"))).toThrow(
      /not valid yet/i
    );
  });

  it("negative: throws when past validTo", () => {
    const p = mkPromo({ validTo: new Date("2020-01-01T00:00:00Z") });
    expect(() => assertPromoUsable(p, new Date("2026-01-01T00:00:00Z"))).toThrow(
      /expired/i
    );
  });
});

describe("computePromoDiscount", () => {
  const tidA = "10000000-0000-0000-0000-0000000000aa";
  const tidB = "10000000-0000-0000-0000-0000000000bb";

  it("positive: percentage off eligible subtotal", () => {
    const p = mkPromo({ discountPercent: 15, isFlat: false });
    const { discountPaise, eligibleSubtotalPaise } = computePromoDiscount(p, [
      { tierId: tidA, unitPriceLockedPaise: 10_000 },
    ]);
    expect(eligibleSubtotalPaise).toBe(10_000);
    expect(discountPaise).toBe(1500);
  });

  it("positive: flat discount capped by eligible subtotal", () => {
    const p = mkPromo({
      isFlat: true,
      discountFlatPaise: 5000,
      discountPercent: null,
    });
    const { discountPaise } = computePromoDiscount(p, [
      { tierId: tidA, unitPriceLockedPaise: 3000 },
    ]);
    expect(discountPaise).toBe(3000);
  });

  it("negative: throws when eligible subtotal below minimum", () => {
    const p = mkPromo({ minOrderAmountPaise: 10_000 });
    expect(() =>
      computePromoDiscount(p, [{ tierId: tidA, unitPriceLockedPaise: 5000 }])
    ).toThrow(/minimum order/i);
  });

  it("negative: tier restriction excludes all basket lines", () => {
    const promoId = "00000000-0000-0000-0000-000000000001";
    const p = mkPromo({
      id: promoId,
      minOrderAmountPaise: 0,
      tierRestrictions: [
        {
          promoCodeId: promoId,
          tierId: tidA,
        } as PromoCodeTier,
      ],
    });
    expect(() =>
      computePromoDiscount(p, [{ tierId: tidB, unitPriceLockedPaise: 5000 }])
    ).toThrow(/No tickets in this order match/i);
  });

  it("positive: tier restriction applies discount only to eligible lines", () => {
    const promoId = "00000000-0000-0000-0000-000000000001";
    const p = mkPromo({
      id: promoId,
      discountPercent: 10,
      minOrderAmountPaise: 0,
      tierRestrictions: [
        { promoCodeId: promoId, tierId: tidA } as PromoCodeTier,
      ],
    });
    const { discountPaise, eligibleSubtotalPaise } = computePromoDiscount(p, [
      { tierId: tidA, unitPriceLockedPaise: 10_000 },
      { tierId: tidB, unitPriceLockedPaise: 10_000 },
    ]);
    expect(eligibleSubtotalPaise).toBe(10_000);
    expect(discountPaise).toBe(1000);
  });
});


describe("buildPromoLineDetails", () => {
  const tidA = "10000000-0000-0000-0000-0000000000aa";
  const tidB = "10000000-0000-0000-0000-0000000000bb";

  it("marks excluded tiers when promo is restricted", () => {
    const promoId = "00000000-0000-0000-0000-000000000001";
    const p = mkPromo({
      id: promoId,
      tierRestrictions: [
        { promoCodeId: promoId, tierId: tidA } as PromoCodeTier,
      ],
    });
    const names = new Map<string, string>([
      [tidA, "General"],
      [tidB, "VIP"],
    ]);
    const out = buildPromoLineDetails(
      p,
      [
        { tierId: tidA, unitPriceLockedPaise: 1000 },
        { tierId: tidB, unitPriceLockedPaise: 2000 },
      ],
      names
    );
    expect(out[0].eligible).toBe(true);
    expect(out[0].reason).toBe("included");
    expect(out[1].eligible).toBe(false);
    expect(out[1].reason).toBe("tier_excluded_by_promo");
  });
});
