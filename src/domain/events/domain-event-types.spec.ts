// src/domain/events/domain-event-types.spec.ts
import { DomainEventType, resolveDomainEventType } from './domain-event-types';
import { VerificationEvent } from '../state-machine/verification-state-machine';
import { VerificationStatus } from '../value-objects/verification-status.enum';
import { it, expect, describe } from '@jest/globals';

describe('resolveDomainEventType', () => {
  it('resolves kyc.initiated to KycInitiated', () => {
    expect(
      resolveDomainEventType(VerificationEvent.KYC_INITIATED, VerificationStatus.INITIATED),
    ).toBe(DomainEventType.KYC_INITIATED);
  });

  it('resolves all.passed to KycApproved', () => {
    expect(resolveDomainEventType(VerificationEvent.ALL_PASSED, VerificationStatus.VERIFIED)).toBe(
      DomainEventType.KYC_APPROVED,
    );
  });

  it('resolves step.failed to KycRejected', () => {
    expect(resolveDomainEventType(VerificationEvent.STEP_FAILED, VerificationStatus.REJECTED)).toBe(
      DomainEventType.KYC_REJECTED,
    );
  });

  it('resolves risk.elevated to EddEscalated', () => {
    expect(
      resolveDomainEventType(
        VerificationEvent.RISK_ELEVATED,
        VerificationStatus.ESCALATED_TO_MANUAL,
      ),
    ).toBe(DomainEventType.EDD_ESCALATED);
  });

  it('resolves compliance.freeze to AccountSuspended', () => {
    expect(
      resolveDomainEventType(VerificationEvent.COMPLIANCE_FREEZE, VerificationStatus.SUSPENDED),
    ).toBe(DomainEventType.ACCOUNT_SUSPENDED);
  });

  it('resolves compliance.lift to AccountReinstated', () => {
    expect(
      resolveDomainEventType(
        VerificationEvent.COMPLIANCE_LIFT,
        VerificationStatus.VERIFICATION_IN_PROGRESS,
      ),
    ).toBe(DomainEventType.ACCOUNT_REINSTATED);
  });

  it('falls back to STATE_TRANSITION_GENERIC for step.passed (no discrete spec event)', () => {
    expect(
      resolveDomainEventType(
        VerificationEvent.STEP_PASSED,
        VerificationStatus.VERIFICATION_IN_PROGRESS,
      ),
    ).toBe(DomainEventType.STATE_TRANSITION_GENERIC);
  });
});
