// src/domain/strategies/cbn-tier-selector.spec.ts
import { CbnTierSelector } from './cbn-tier-selector';
import { KycTier } from '../value-objects/kyc-tier.enum';
import { it, expect, describe } from '@jest/globals';

describe('CbnTierSelector', () => {
  const selector = new CbnTierSelector();
  const base = { bvnVerified: false, ninVerified: false, addressVerified: false, isPep: false };

  it('assigns CBN_TIER_1 for BVN or NIN alone', () => {
    expect(selector.selectTier({ ...base, bvnVerified: true })).toBe(KycTier.CBN_TIER_1);
    expect(selector.selectTier({ ...base, ninVerified: true })).toBe(KycTier.CBN_TIER_1);
  });

  it('assigns CBN_TIER_2 for BVN + NIN without a verified address', () => {
    expect(selector.selectTier({ ...base, bvnVerified: true, ninVerified: true })).toBe(
      KycTier.CBN_TIER_2,
    );
  });

  it('assigns CBN_TIER_3 for full BVN + NIN + address CDD', () => {
    expect(
      selector.selectTier({
        bvnVerified: true,
        ninVerified: true,
        addressVerified: true,
        isPep: false,
      }),
    ).toBe(KycTier.CBN_TIER_3);
  });

  it('forces CBN_TIER_3 for a PEP regardless of document completeness', () => {
    expect(selector.selectTier({ ...base, bvnVerified: true, isPep: true })).toBe(
      KycTier.CBN_TIER_3,
    );
  });

  it('rejects onboarding with neither BVN nor NIN verified', () => {
    expect(() => selector.selectTier(base)).toThrow(/BVN or NIN/);
  });
});
