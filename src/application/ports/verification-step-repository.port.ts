// src/application/ports/verification-step-repository.port.ts
export interface VerificationStepRecord {
  stepId: string;
  requestId: string;
  vendorType: string | null;
  vendorAdapterVersion: string;
  stepOrder: number;
  status: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'FAILED' | 'SKIPPED' | 'TIMED_OUT';
  vendorReferenceId: string | null;
  startedAt: Date | null;
  completedAt: Date | null;
  retryCount: number;
  errorCode: string | null;
}

/**
 * Persists individual VerificationStep records — the per-step execution
 * detail Scenario B4.5 (RBI On-Site Inspection) explicitly requires:
 * "All verification steps attempted—successful and failed—with
 * timestamps, vendor used, and result details." WorkflowEngine's
 * StepExecutionResult (Day 3) previously existed only in memory for the
 * duration of a single executeWorkflow() call and was never persisted —
 * this port closes that gap.
 */
export interface VerificationStepRepositoryPort {
  saveMany(steps: VerificationStepRecord[]): Promise<void>;
  findByRequestId(requestId: string): Promise<VerificationStepRecord[]>;
}
