import type { PromoCode, PromoCodeTier } from "../generated/prisma/client.js";

/** One row per seat (expanded line) for transparency in promo preview. */
export type PromoLineDetail = {
  tierId: string;
  tierName: string;
  unitPriceLockedPaise: number;
  eligible: boolean;
  reason: "included" | "tier_excluded_by_promo";
};

export function buildPromoLineDetails(
  promo: PromoCode & { tierRestrictions: PromoCodeTier[] },
  ticketLines: { tierId: string; unitPriceLockedPaise: number }[],
  tierNames: Map<string, string>
): PromoLineDetail[] {
  return ticketLines.map((line) => {
    const eligible =
      promo.tierRestrictions.length === 0
        ? true
        : promo.tierRestrictions.some((r) => r.tierId === line.tierId);
    return {
      tierId: line.tierId,
      tierName: tierNames.get(line.tierId) ?? line.tierId,
      unitPriceLockedPaise: line.unitPriceLockedPaise,
      eligible,
      reason: eligible ? "included" : "tier_excluded_by_promo",
    };
  });
}

export function computePromoDiscount(
  promo: PromoCode & { tierRestrictions: PromoCodeTier[] },
  ticketLines: { tierId: string; unitPriceLockedPaise: number }[]
): { discountPaise: number; eligibleSubtotalPaise: number } {
  const eligible =
    promo.tierRestrictions.length === 0
      ? ticketLines
      : ticketLines.filter((t) =>
          promo.tierRestrictions.some((r) => r.tierId === t.tierId)
        );
  const eligibleSubtotalPaise = eligible.reduce(
    (s, t) => s + t.unitPriceLockedPaise,
    0
  );
  if (promo.tierRestrictions.length > 0 && eligible.length === 0) {
    throw new Error(
      "No tickets in this order match this promo's tier restrictions."
    );
  }
  if (eligibleSubtotalPaise < promo.minOrderAmountPaise) {
    throw new Error(
      `Minimum order for this promo is ₹${(promo.minOrderAmountPaise / 100).toFixed(2)} (eligible subtotal too low).`
    );
  }
  let discountPaise = 0;
  if (promo.isFlat) {
    discountPaise = Math.min(promo.discountFlatPaise ?? 0, eligibleSubtotalPaise);
  } else {
    const p = promo.discountPercent ?? 0;
    discountPaise = Math.min(
      Math.round((eligibleSubtotalPaise * p) / 100),
      eligibleSubtotalPaise
    );
  }
  return { discountPaise, eligibleSubtotalPaise };
}

export function assertPromoUsable(promo: PromoCode, now: Date): void {
  if (promo.maxUses != null && promo.usedCount >= promo.maxUses) {
    throw new Error("Promo code has reached its usage limit.");
  }
  if (promo.validFrom && now < promo.validFrom) {
    throw new Error("Promo code is not valid yet.");
  }
  if (promo.validTo && now > promo.validTo) {
    throw new Error("Promo code has expired.");
  }
}
