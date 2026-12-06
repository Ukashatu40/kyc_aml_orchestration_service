// src/domain/value-objects/tier-order.ts
import { KycTier } from './kyc-tier.enum';
import { Jurisdiction } from './jurisdiction.enum';

/**
 * Single source of truth for "which tier is higher" — replaces three
 * previously duplicated, India-only hardcoded arrays that lived in
 * initiate-kyc.use-case.ts, escalate-kyc-tier.use-case.ts, and
 * customer.entity.ts. Tier order is jurisdiction-scoped rather than one
 * flat global ladder: an India FULL customer and a Nigeria CBN_TIER_2
 * customer aren't comparable on the same scale — each jurisdiction has its
 * own independent three-rung progression.
 */
export const TIER_ORDER_BY_JURISDICTION: Record<Jurisdiction, KycTier[]> = {
  [Jurisdiction.INDIA]: [KycTier.MINIMUM, KycTier.FULL, KycTier.EDD],
  [Jurisdiction.NIGERIA]: [KycTier.CBN_TIER_1, KycTier.CBN_TIER_2, KycTier.CBN_TIER_3],
};

/** True when `to` is strictly further along `jurisdiction`'s tier ladder than `from`. */
export function isTierUpgrade(from: KycTier, to: KycTier, jurisdiction: Jurisdiction): boolean {
  const order = TIER_ORDER_BY_JURISDICTION[jurisdiction];
  return order.indexOf(to) > order.indexOf(from);
}

/** The enhanced-due-diligence rung of a jurisdiction's ladder: EDD in India, CBN Tier 3 in Nigeria. */
export function highestTier(jurisdiction: Jurisdiction): KycTier {
  const order = TIER_ORDER_BY_JURISDICTION[jurisdiction];
  return order[order.length - 1];
}
