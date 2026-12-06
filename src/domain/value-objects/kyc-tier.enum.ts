export enum KycTier {
  MINIMUM = 'MINIMUM',
  FULL = 'FULL',
  EDD = 'EDD', // Enhanced Due Diligence
  // Nigeria — CBN's three-tier KYC framework (circular FPR/DIR/CIR/01/001,
  // 2013, as amended). Tier is a function of which identity checks have
  // been completed (BVN, BVN+NIN, BVN+NIN+address), not a loan-amount
  // threshold like India's tiers — see cbn-tier-selector.ts.
  CBN_TIER_1 = 'CBN_TIER_1',
  CBN_TIER_2 = 'CBN_TIER_2',
  CBN_TIER_3 = 'CBN_TIER_3',
}
