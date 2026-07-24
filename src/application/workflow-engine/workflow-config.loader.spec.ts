import { writeFileSync, mkdtempSync, rmSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { loadWorkflowConfig } from './workflow-config.loader';
import { it, expect, describe, beforeEach, afterEach } from '@jest/globals';

describe('loadWorkflowConfig', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'wf-'));
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  function writeConfig(yaml: string): string {
    const path = join(dir, 'test.yml');
    writeFileSync(path, yaml);
    return path;
  }

  it('loads a valid workflow config', () => {
    const path = writeConfig(`
tier: MINIMUM
description: test
targetCompletionMinutes: 5
approvalAuthority: AUTOMATED
requiredDocuments:
  - documentType: AADHAAR
    mandatory: true
steps:
  - stepName: step1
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
`);
    const config = loadWorkflowConfig(path);
    expect(config.tier).toBe('MINIMUM');
    expect(config.steps).toHaveLength(1);
  });

  it('throws when tier is missing', () => {
    const path = writeConfig('description: test\nsteps: []');
    expect(() => loadWorkflowConfig(path)).toThrow(/missing "tier"/);
  });

  it('throws when steps is empty', () => {
    const path = writeConfig('tier: MINIMUM\nsteps: []\nrequiredDocuments: []');
    expect(() => loadWorkflowConfig(path)).toThrow(/non-empty array/);
  });

  it('throws when requiredDocuments is not an array', () => {
    const path = writeConfig(
      'tier: MINIMUM\nsteps:\n  - stepName: x\n    order: 1\n    vendorType: DIGILOCKER\nrequiredDocuments: notanarray',
    );
    expect(() => loadWorkflowConfig(path)).toThrow(/must be an array/);
  });

  it('throws on duplicate step order values', () => {
    const path = writeConfig(`
tier: MINIMUM
requiredDocuments: []
steps:
  - stepName: a
    order: 1
    vendorType: DIGILOCKER
  - stepName: b
    order: 1
    vendorType: CKYC
`);
    expect(() => loadWorkflowConfig(path)).toThrow(/duplicate step "order"/);
  });

  it('throws when a non-manual step is missing vendorType', () => {
    const path = writeConfig(`
tier: MINIMUM
requiredDocuments: []
steps:
  - stepName: a
    order: 1
`);
    expect(() => loadWorkflowConfig(path)).toThrow(/vendorType is required/);
  });

  it('allows a manual step with no vendorType', () => {
    const path = writeConfig(`
tier: EDD
requiredDocuments: []
steps:
  - stepName: review
    order: 1
    isManualStep: true
`);
    expect(() => loadWorkflowConfig(path)).not.toThrow();
  });
});
