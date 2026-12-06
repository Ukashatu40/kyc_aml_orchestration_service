// src/domain/strategies/edd.strategy.spec.ts
import { writeFileSync, mkdtempSync, rmSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { EddStrategy } from './edd.strategy';
import { KycTier } from '../value-objects/kyc-tier.enum';
import { it, expect, describe, beforeEach, afterEach } from '@jest/globals';

describe('EddStrategy', () => {
  let dir: string;
  let configPath: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'strategy-'));
    configPath = join(dir, 'edd.yml');
    writeFileSync(
      configPath,
      `
tier: EDD
description: test fixture
targetCompletionMinutes: 2880
approvalAuthority: MANDATORY_COMPLIANCE_REVIEW
requiredDocuments:
  - documentType: PAN
    mandatory: true
  - documentType: AADHAAR
    mandatory: true
  - documentType: ADDRESS_PROOF
    mandatory: true
  - documentType: INCOME_PROOF
    mandatory: true
steps:
  - stepName: ckyc-search
    vendorType: CKYC
    order: 1
    parallelGroup: null
    guardExpression: null
    timeoutSeconds: 30
  - stepName: compliance-officer-review
    vendorType: null
    order: 2
    parallelGroup: null
    guardExpression: null
    timeoutSeconds: null
    isManualStep: true
ckycUpload:
  timing: IMMEDIATE
  deadlineDays: 0
reVerification:
  frequency: QUARTERLY_PLUS_TRIGGER_BASED
documentRetentionYears: 10
ongoingMonitoring: FULL
`,
    );
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('reports the EDD tier', () => {
    expect(new EddStrategy(configPath).tier).toBe(KycTier.EDD);
  });

  it('caches the loaded config across repeated calls', () => {
    const strategy = new EddStrategy(configPath);
    expect(strategy.getWorkflowConfig()).toBe(strategy.getWorkflowConfig());
  });

  it('derives getRequiredDocuments from the loaded config', () => {
    const strategy = new EddStrategy(configPath);
    expect(strategy.getRequiredDocuments()).toEqual([
      { documentType: 'PAN', mandatory: true },
      { documentType: 'AADHAAR', mandatory: true },
      { documentType: 'ADDRESS_PROOF', mandatory: true },
      { documentType: 'INCOME_PROOF', mandatory: true },
    ]);
  });

  it('derives getApprovalAuthority from the loaded config', () => {
    const strategy = new EddStrategy(configPath);
    expect(strategy.getApprovalAuthority()).toBe('MANDATORY_COMPLIANCE_REVIEW');
  });

  it('derives getCompletionTargetMinutes from the loaded config (48 hours)', () => {
    const strategy = new EddStrategy(configPath);
    expect(strategy.getCompletionTargetMinutes()).toBe(2880);
  });

  it('defaults to the production config/workflows/edd.yml path', () => {
    const strategy = new EddStrategy();
    expect(strategy.getWorkflowConfig().tier).toBe('EDD');
  });

  it('returns the code-level verification steps summary', () => {
    const strategy = new EddStrategy(configPath);
    expect(strategy.getVerificationSteps()).toEqual([
      { stepName: 'ckyc-search', vendorType: 'CKYC', order: 1 },
      { stepName: 'digilocker-fetch', vendorType: 'DIGILOCKER', order: 2, parallelGroup: 'docs' },
      { stepName: 'video-kyc-session', vendorType: 'VIDEO_KYC', order: 3 },
      { stepName: 'full-aml-screen-adverse-media', vendorType: 'AML_SCREENING', order: 4 },
      { stepName: 'ongoing-monitoring-register', vendorType: 'AML_SCREENING', order: 5 },
      { stepName: 'ckyc-upload', vendorType: 'CKYC', order: 6 },
    ]);
  });

  it('returns the code-level retry policy summary', () => {
    const strategy = new EddStrategy(configPath);
    expect(strategy.getRetryPolicy()).toEqual({
      maxRetries: 2,
      initialDelayMs: 1000,
      backoffMultiplier: 2,
      maxDelayMs: 5000,
    });
  });
});
