// src/domain/strategies/cbn-tiered-kyc.strategy.spec.ts
import { CbnTieredKycStrategy } from './cbn-tiered-kyc.strategy';
import { KycTier } from '../value-objects/kyc-tier.enum';
import { VendorType } from '../../application/ports/kyc-vendor.port';
import { it, expect, describe } from '@jest/globals';

// Deliberately reads the real config/workflows/cbn-tier-*.yml files (the
// default path), not fixtures: these YAMLs are loaded lazily at first use,
// so a typo in one would otherwise only surface on the first live request.
describe('CbnTieredKycStrategy (real production YAMLs)', () => {
  const cases: Array<[KycTier.CBN_TIER_1 | KycTier.CBN_TIER_2 | KycTier.CBN_TIER_3, string]> = [
    [KycTier.CBN_TIER_1, 'AUTOMATED'],
    [KycTier.CBN_TIER_2, 'AUTOMATED_WITH_EXCEPTION_QUEUE'],
    [KycTier.CBN_TIER_3, 'MANDATORY_COMPLIANCE_REVIEW'],
  ];

  it.each(cases)(
    '%s loads, matches its tier, and uses only Nigerian/shared vendors',
    (tier, approval) => {
      const strategy = new CbnTieredKycStrategy(tier);
      const config = strategy.getWorkflowConfig();
      expect(config.tier).toBe(tier);
      expect(strategy.getApprovalAuthority()).toBe(approval);

      const allowed = [
        VendorType.BVN,
        VendorType.NIN,
        VendorType.AML_SCREENING,
        VendorType.VIDEO_KYC,
      ];
      for (const step of strategy.getVerificationSteps()) {
        expect(allowed).toContain(step.vendorType);
      }
    },
  );

  it('Tier 3 ends in a mandatory manual compliance review that getVerificationSteps omits', () => {
    const strategy = new CbnTieredKycStrategy(KycTier.CBN_TIER_3);
    const steps = strategy.getWorkflowConfig().steps;
    expect(steps[steps.length - 1]).toMatchObject({
      stepName: 'compliance-officer-review',
      isManualStep: true,
    });
    expect(strategy.getVerificationSteps().map((s) => s.stepName)).not.toContain(
      'compliance-officer-review',
    );
  });

  it('Tier 2 verifies BVN and NIN in the same parallel group', () => {
    const config = new CbnTieredKycStrategy(KycTier.CBN_TIER_2).getWorkflowConfig();
    const identity = config.steps.filter((s) => s.parallelGroup === 'identity');
    expect(identity.map((s) => s.vendorType).sort()).toEqual([VendorType.BVN, VendorType.NIN]);
  });
});
