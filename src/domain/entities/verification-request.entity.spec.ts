// src/domain/entities/verification-request.entity.spec.ts
import { VerificationRequest, VerificationRequestProps } from './verification-request.entity';
import { KycTier } from '../value-objects/kyc-tier.enum';
import { VerificationStatus } from '../value-objects/verification-status.enum';
import { describe, it, expect } from '@jest/globals';

const baseProps = () => ({
  requestId: 'req-001',
  customerId: 'cust-001',
  tier: KycTier.MINIMUM,
  workflowConfigVersion: 'minimum-kyc@v1',
  initiatedBy: 'system',
  expiresAt: new Date(Date.now() + 60_000),
});

const fullProps = (
  overrides: Partial<VerificationRequestProps> = {},
): VerificationRequestProps => ({
  requestId: 'req-001',
  customerId: 'cust-001',
  tier: KycTier.MINIMUM,
  workflowConfigVersion: 'minimum-kyc@v1',
  currentStep: null,
  status: VerificationStatus.NOT_STARTED,
  initiatedBy: 'system',
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  completedAt: null,
  expiresAt: new Date(Date.now() + 60_000),
  retryOf: null,
  ...overrides,
});

describe('VerificationRequest entity', () => {
  it('creates a valid verification request in NOT_STARTED status with no current step', () => {
    const request = VerificationRequest.create(baseProps());
    expect(request.requestId).toBe('req-001');
    expect(request.status).toBe(VerificationStatus.NOT_STARTED);
    expect(request.currentStep).toBeNull();
  });

  it('rejects an expiresAt that is not in the future', () => {
    expect(() =>
      VerificationRequest.create({ ...baseProps(), expiresAt: new Date(Date.now() - 1000) }),
    ).toThrow('VerificationRequest.expiresAt must be in the future');
  });

  it('rejects an expiresAt exactly equal to now', () => {
    const now = new Date();
    expect(() => VerificationRequest.create({ ...baseProps(), expiresAt: now })).toThrow();
  });

  it('reconstitutes from persisted props without re-validating expiry', () => {
    const request = VerificationRequest.reconstitute(
      fullProps({ expiresAt: new Date(Date.now() - 1000), currentStep: 'digilocker-fetch' }),
    );
    expect(request.requestId).toBe('req-001');
    expect(request.currentStep).toBe('digilocker-fetch');
  });

  it('reports isExpired = true when past expiry and not yet completed', () => {
    const request = VerificationRequest.reconstitute(
      fullProps({ expiresAt: new Date(Date.now() - 1000), completedAt: null }),
    );
    expect(request.isExpired).toBe(true);
  });

  it('reports isExpired = false once completed, even past the original expiry', () => {
    const request = VerificationRequest.reconstitute(
      fullProps({ expiresAt: new Date(Date.now() - 1000), completedAt: new Date() }),
    );
    expect(request.isExpired).toBe(false);
  });

  it('reports isExpired = false while expiresAt is still in the future', () => {
    const request = VerificationRequest.create(baseProps());
    expect(request.isExpired).toBe(false);
  });

  it('advances the current step', () => {
    const request = VerificationRequest.create(baseProps());
    request.advanceToStep('digilocker-fetch');
    expect(request.currentStep).toBe('digilocker-fetch');
  });

  it('rejects advancing a step on an already-completed request', () => {
    const request = VerificationRequest.reconstitute(fullProps({ completedAt: new Date() }));
    expect(() => request.advanceToStep('aml-screen')).toThrow(
      'Cannot advance a completed verification request',
    );
  });

  it('marks the request VERIFIED with a completion timestamp', () => {
    const request = VerificationRequest.create(baseProps());
    request.markCompleted(VerificationStatus.VERIFIED);
    expect(request.status).toBe(VerificationStatus.VERIFIED);
    expect(request.toProps().completedAt).toBeInstanceOf(Date);
  });

  it('marks the request REJECTED with a completion timestamp', () => {
    const request = VerificationRequest.create(baseProps());
    request.markCompleted(VerificationStatus.REJECTED);
    expect(request.status).toBe(VerificationStatus.REJECTED);
    expect(request.toProps().completedAt).toBeInstanceOf(Date);
  });

  it('toProps returns a snapshot copy, not a live reference', () => {
    const request = VerificationRequest.create(baseProps());
    const before = request.toProps();
    request.advanceToStep('digilocker-fetch');
    expect(before.currentStep).toBeNull();
    expect(request.toProps().currentStep).toBe('digilocker-fetch');
  });
});
