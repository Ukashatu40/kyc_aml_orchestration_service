// src/application/workflow-engine/step-result-mapper.ts
import { randomUUID } from 'crypto';
import { StepExecutionResult } from './workflow-engine.types';
import { WorkflowStepYaml } from './workflow-config.schema';
import { VerificationStepRecord } from '../ports/verification-step-repository.port';

/** Maps WorkflowEngine's in-memory StepExecutionResult array to persistable VerificationStepRecord rows. */
export function mapStepResultsToRecords(
  requestId: string,
  configSteps: WorkflowStepYaml[],
  results: StepExecutionResult[],
  now: Date = new Date(),
): VerificationStepRecord[] {
  return results.map((result) => {
    const configStep = configSteps.find((s) => s.stepName === result.stepName);
    return {
      stepId: randomUUID(),
      requestId,
      vendorType: result.vendorType,
      vendorAdapterVersion: '1.0.0',
      stepOrder: configStep?.order ?? 0,
      status: result.skipped
        ? 'SKIPPED'
        : result.awaitingCallback
          ? 'IN_PROGRESS'
          : result.succeeded
            ? 'COMPLETED'
            : 'FAILED',
      vendorReferenceId: (result.vendorResult?.vendorReferenceId as string) ?? null,
      startedAt: result.skipped ? null : now,
      completedAt: result.skipped || result.awaitingCallback ? null : now,
      retryCount: 0,
      // Prefer the normalised code; fall back to a truncated message so an
      // unexpected exception can't dump an arbitrarily long raw string into the row.
      errorCode:
        result.errorCode ??
        result.vendorResult?.vendorErrorCode ??
        (result.error ? result.error.slice(0, 200) : null),
    };
  });
}
