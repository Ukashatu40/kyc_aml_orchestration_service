// src/domain/strategies/minimum-kyc.strategy.spec.ts
import { writeFileSync, mkdtempSync, rmSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { MinimumKycStrategy } from './minimum-kyc.strategy';
import { KycTier } from '../value-objects/kyc-tier.enum';
import { it, expect, describe, beforeEach, afterEach } from '@jest/globals';

describe('MinimumKycStrategy', () => {
  let dir: string;
  let configPath: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'strategy-'));
    configPath = join(dir, 'minimum-kyc.yml');
    writeFileSync(
      configPath,
      `
tier: MINIMUM
description: test fixture
targetCompletionMinutes: 5
approvalAuthority: AUTOMATED
requiredDocuments:
  - documentType: AADHAAR
    mandatory: true
steps:
  - stepName: aadhaar-otp-fetch
    vendorType: DIGILOCKER
    order: 1
    parallelGroup: null
    guardExpression: null
    timeoutSeconds: 30
ckycUpload:
  timing: DEFERRED
  deadlineDays: 10
reVerification:
  frequency: ANNUAL
documentRetentionYears: 5
ongoingMonitoring: false
`,
    );
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('reports the MINIMUM tier', () => {
    expect(new MinimumKycStrategy(configPath).tier).toBe(KycTier.MINIMUM);
  });

  it('loads its workflow config from the given path', () => {
    const strategy = new MinimumKycStrategy(configPath);
    expect(strategy.getWorkflowConfig().tier).toBe('MINIMUM');
  });

  it('caches the loaded config across repeated calls', () => {
    const strategy = new MinimumKycStrategy(configPath);
    const first = strategy.getWorkflowConfig();
    const second = strategy.getWorkflowConfig();
    expect(first).toBe(second);
  });

  it('derives getRequiredDocuments from the loaded config', () => {
    const strategy = new MinimumKycStrategy(configPath);
    expect(strategy.getRequiredDocuments()).toEqual([{ documentType: 'AADHAAR', mandatory: true }]);
  });

  it('derives getApprovalAuthority from the loaded config', () => {
    const strategy = new MinimumKycStrategy(configPath);
    expect(strategy.getApprovalAuthority()).toBe('AUTOMATED');
  });

  it('derives getCompletionTargetMinutes from the loaded config', () => {
    const strategy = new MinimumKycStrategy(configPath);
    expect(strategy.getCompletionTargetMinutes()).toBe(5);
  });

  it('defaults to the production config/workflows/minimum-kyc.yml path', () => {
    const strategy = new MinimumKycStrategy();
    expect(strategy.getWorkflowConfig().tier).toBe('MINIMUM');
  });

  it('returns the code-level verification steps summary', () => {
    const strategy = new MinimumKycStrategy(configPath);
    expect(strategy.getVerificationSteps()).toEqual([
      { stepName: 'aadhaar-otp-fetch', vendorType: 'DIGILOCKER', order: 1 },
      { stepName: 'basic-name-screen', vendorType: 'AML_SCREENING', order: 2 },
    ]);
  });

  it('returns the code-level retry policy summary', () => {
    const strategy = new MinimumKycStrategy(configPath);
    expect(strategy.getRetryPolicy()).toEqual({
      maxRetries: 3,
      initialDelayMs: 1000,
      backoffMultiplier: 2,
      maxDelayMs: 8000,
    });
  });
});
