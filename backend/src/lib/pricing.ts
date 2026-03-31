import type { TicketTier } from "../generated/prisma/client.js";

export type TierPricingInput = Pick<
  TicketTier,
  | "basePricePaise"
  | "capacity"
  | "threshold1Pct"
  | "bump1Pct"
  | "threshold2Pct"
  | "bump2Pct"
>;

/**
 * Dynamic price from base + two threshold bumps.
 * percentSold = (sold + reserved) / capacity * 100
 * - Above threshold1: multiply by (1 + bump1Pct/100)
 * - Above threshold2: multiply again by (1 + bump2Pct/100)
 *
 * Reserved-but-unpaid tickets count toward sold% so pricing reflects
 * scarcity including holds (documented in README).
 */
export function computeDynamicUnitPricePaise(
  tier: TierPricingInput,
  soldCount: number,
  reservedCount: number
): number {
  if (tier.capacity <= 0) return tier.basePricePaise;
  const committed = soldCount + reservedCount;
  const pct = (committed / tier.capacity) * 100;
  let mult = 1;
  if (pct > tier.threshold2Pct) {
    mult *= 1 + tier.bump2Pct / 100;
  }
  if (pct > tier.threshold1Pct) {
    mult *= 1 + tier.bump1Pct / 100;
  }
  return Math.round(tier.basePricePaise * mult);
}

export function formatThresholdHint(tier: TierPricingInput): string {
  return `Price increases when more than ${tier.threshold1Pct}% sold (+${tier.bump1Pct}%), and again above ${tier.threshold2Pct}% (+${tier.bump2Pct}% on top of prior tier).`;
}
