// src/domain/strategies/cbn-tier-selector.ts
import { KycTier } from '../value-objects/kyc-tier.enum';

export interface CbnTierSelectionContext {
  bvnVerified: boolean;
  ninVerified: boolean;
  addressVerified: boolean;
  isPep: boolean;
}

/**
 * Nigeria's CBN Tiered KYC framework (circular FPR/DIR/CIR/01/001, 2013, as
 * amended by later CBN circulars — most recently Dec 2023's BVN+NIN
 * mandate for Tiers 2/3). Unlike India's loan-amount-driven TierSelector,
 * tier here is a direct function of which identity checks have been
 * completed: Tier 1 = BVN or NIN linked (₦30,000 daily / ₦300,000 balance
 * limit), Tier 2 = BVN + NIN linked (₦200,000 daily / ₦500,000 balance),
 * Tier 3 = BVN + NIN + verified address + full CDD (₦1,000,000 daily /
 * ₦5,000,000 balance). PEP status forces Tier 3 regardless of document
 * completeness, mirroring India's EDD-for-PEP rule. The ₦ limits
 * themselves are illustrative of the framework and CBN-revisable — they
 * are not enforced here (that's a transaction-limit concern, out of this
 * project's scope), only the tier assignment they justify.
 */
export class CbnTierSelector {
  selectTier(context: CbnTierSelectionContext): KycTier {
    if (context.isPep || (context.bvnVerified && context.ninVerified && context.addressVerified)) {
      return KycTier.CBN_TIER_3;
    }
    if (context.bvnVerified && context.ninVerified) {
      return KycTier.CBN_TIER_2;
    }
    if (context.bvnVerified || context.ninVerified) {
      return KycTier.CBN_TIER_1;
    }
    throw new Error(
      'CbnTierSelector: at least one of BVN or NIN verification is required to onboard',
    );
  }
}
