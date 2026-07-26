// src/application/workflow-engine/step-result-mapper.spec.ts
import { mapStepResultsToRecords } from './step-result-mapper';
import { WorkflowStepYaml } from './workflow-config.schema';
import { VendorType } from '../ports/kyc-vendor.port';
import { it, expect, describe } from '@jest/globals';

const configSteps: WorkflowStepYaml[] = [
  {
    stepName: 'a',
    vendorType: VendorType.DIGILOCKER,
    order: 1,
    parallelGroup: null,
    guardExpression: null,
    timeoutSeconds: 30,
  },
  {
    stepName: 'b',
    vendorType: null,
    order: 2,
    parallelGroup: null,
    guardExpression: null,
    timeoutSeconds: null,
    isManualStep: true,
  },
];

describe('mapStepResultsToRecords', () => {
  it('maps a succeeded step to COMPLETED with the correct order from config', () => {
    const records = mapStepResultsToRecords('req-1', configSteps, [
      {
        stepName: 'a',
        vendorType: VendorType.DIGILOCKER,
        succeeded: true,
        skipped: false,
        isManualStep: false,
        vendorResult: { vendorReferenceId: 'ref-1', success: true, normalisedData: {} },
      },
    ]);
    expect(records[0].status).toBe('COMPLETED');
    expect(records[0].stepOrder).toBe(1);
    expect(records[0].vendorReferenceId).toBe('ref-1');
  });

  it('maps a skipped step to SKIPPED with null timestamps', () => {
    const records = mapStepResultsToRecords('req-1', configSteps, [
      {
        stepName: 'a',
        vendorType: VendorType.DIGILOCKER,
        succeeded: true,
        skipped: true,
        isManualStep: false,
      },
    ]);
    expect(records[0].status).toBe('SKIPPED');
    expect(records[0].startedAt).toBeNull();
  });

  it('maps a failed step to FAILED with the error message', () => {
    const records = mapStepResultsToRecords('req-1', configSteps, [
      {
        stepName: 'a',
        vendorType: VendorType.DIGILOCKER,
        succeeded: false,
        skipped: false,
        isManualStep: false,
        error: 'vendor exploded',
      },
    ]);
    expect(records[0].status).toBe('FAILED');
    expect(records[0].errorCode).toBe('vendor exploded');
  });

  it('maps an awaiting-callback step to IN_PROGRESS', () => {
    const records = mapStepResultsToRecords('req-1', configSteps, [
      {
        stepName: 'a',
        vendorType: VendorType.DIGILOCKER,
        succeeded: true,
        skipped: false,
        isManualStep: false,
        awaitingCallback: true,
      },
    ]);
    expect(records[0].status).toBe('IN_PROGRESS');
    expect(records[0].completedAt).toBeNull();
  });

  it('maps a manual step with null vendorType correctly', () => {
    const records = mapStepResultsToRecords('req-1', configSteps, [
      { stepName: 'b', vendorType: null, succeeded: true, skipped: false, isManualStep: true },
    ]);
    expect(records[0].vendorType).toBeNull();
    expect(records[0].status).toBe('COMPLETED');
  });
});
