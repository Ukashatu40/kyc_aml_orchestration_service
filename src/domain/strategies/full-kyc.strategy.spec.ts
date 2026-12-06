// src/domain/strategies/full-kyc.strategy.spec.ts
import { writeFileSync, mkdtempSync, rmSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { FullKycStrategy } from './full-kyc.strategy';
import { KycTier } from '../value-objects/kyc-tier.enum';
import { it, expect, describe, beforeEach, afterEach } from '@jest/globals';

describe('FullKycStrategy', () => {
  let dir: string;
  let configPath: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'strategy-'));
    configPath = join(dir, 'full-kyc.yml');
    writeFileSync(
      configPath,
      `
tier: FULL
description: test fixture
targetCompletionMinutes: 30
approvalAuthority: AUTOMATED_WITH_EXCEPTION_QUEUE
requiredDocuments:
  - documentType: PAN
    mandatory: true
  - documentType: AADHAAR
    mandatory: true
  - documentType: ADDRESS_PROOF
    mandatory: true
steps:
  - stepName: ckyc-search
    vendorType: CKYC
    order: 1
    parallelGroup: null
    guardExpression: null
    timeoutSeconds: 30
ckycUpload:
  timing: DEFERRED
  deadlineDays: 5
reVerification:
  frequency: BIENNIAL
documentRetentionYears: 5
ongoingMonitoring: TRANSACTION_PATTERN_ONLY
`,
    );
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('reports the FULL tier', () => {
    expect(new FullKycStrategy(configPath).tier).toBe(KycTier.FULL);
  });

  it('caches the loaded config across repeated calls', () => {
    const strategy = new FullKycStrategy(configPath);
    expect(strategy.getWorkflowConfig()).toBe(strategy.getWorkflowConfig());
  });

  it('derives getRequiredDocuments from the loaded config', () => {
    const strategy = new FullKycStrategy(configPath);
    expect(strategy.getRequiredDocuments()).toEqual([
      { documentType: 'PAN', mandatory: true },
      { documentType: 'AADHAAR', mandatory: true },
      { documentType: 'ADDRESS_PROOF', mandatory: true },
    ]);
  });

  it('derives getApprovalAuthority from the loaded config', () => {
    const strategy = new FullKycStrategy(configPath);
    expect(strategy.getApprovalAuthority()).toBe('AUTOMATED_WITH_EXCEPTION_QUEUE');
  });

  it('derives getCompletionTargetMinutes from the loaded config', () => {
    const strategy = new FullKycStrategy(configPath);
    expect(strategy.getCompletionTargetMinutes()).toBe(30);
  });

  it('defaults to the production config/workflows/full-kyc.yml path', () => {
    const strategy = new FullKycStrategy();
    expect(strategy.getWorkflowConfig().tier).toBe('FULL');
  });

  it('returns the code-level verification steps summary', () => {
    const strategy = new FullKycStrategy(configPath);
    expect(strategy.getVerificationSteps()).toEqual([
      { stepName: 'ckyc-search', vendorType: 'CKYC', order: 1 },
      { stepName: 'digilocker-fetch', vendorType: 'DIGILOCKER', order: 2, parallelGroup: 'docs' },
      { stepName: 'full-aml-screen', vendorType: 'AML_SCREENING', order: 3 },
      { stepName: 'ckyc-upload', vendorType: 'CKYC', order: 4, guardExpression: 'isFreshKyc' },
    ]);
  });

  it('returns the code-level retry policy summary', () => {
    const strategy = new FullKycStrategy(configPath);
    expect(strategy.getRetryPolicy()).toEqual({
      maxRetries: 2,
      initialDelayMs: 2000,
      backoffMultiplier: 2,
      maxDelayMs: 10000,
    });
  });
});
