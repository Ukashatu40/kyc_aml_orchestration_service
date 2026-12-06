// src/domain/strategies/verification-strategy.interface.ts
import { KycTier } from '../value-objects/kyc-tier.enum';
import { DocumentType } from '../value-objects/document-type.enum';
import { VendorType } from '../../application/ports/kyc-vendor.port';
import { WorkflowConfigYaml } from '../../application/workflow-engine/workflow-config.schema';

export type ApprovalLevel =
  'AUTOMATED' | 'AUTOMATED_WITH_EXCEPTION_QUEUE' | 'MANDATORY_COMPLIANCE_REVIEW';

export interface DocumentRequirement {
  documentType: DocumentType;
  mandatory: boolean;
}

export interface WorkflowStep {
  stepName: string;
  vendorType: VendorType;
  order: number;
  parallelGroup?: string;
  guardExpression?: string;
}

export interface RetryConfiguration {
  maxRetries: number;
  initialDelayMs: number;
  backoffMultiplier: number;
  maxDelayMs: number;
}

/**
 * Strategy Pattern for tier selection (Section A3.3). Adding a fourth tier
 * requires only a new class implementing this interface + a YAML config
 * entry — no changes to WorkflowEngine.
 *
 * `getWorkflowConfig()` is the method the runtime actually calls: it is
 * what `WorkflowConfigProvider` (see initiate-kyc.use-case.ts) delegates to,
 * and what `WorkflowEngine` executes. The five methods below it predate
 * `getWorkflowConfig()` and describe the same strategy at a coarser,
 * code-level granularity for callers that don't need the full
 * engine-executable YAML shape — `getRequiredDocuments`,
 * `getApprovalAuthority`, and `getCompletionTargetMinutes` derive directly
 * from the loaded config (their return types line up exactly with the YAML
 * schema's `requiredDocuments`/`approvalAuthority`/`targetCompletionMinutes`
 * fields, so there is exactly one source of truth). `getVerificationSteps`
 * and `getRetryPolicy` stay as simplified, hand-maintained summaries: the
 * YAML schema tracks retry policy per-step and allows a nullable
 * `vendorType` for manual steps, neither of which this coarser
 * `WorkflowStep`/`RetryConfiguration` shape can represent without changing
 * the interface's public contract.
 */
export interface VerificationStrategy {
  readonly tier: KycTier;
  getWorkflowConfig(): WorkflowConfigYaml;
  getRequiredDocuments(): DocumentRequirement[];
  getVerificationSteps(): WorkflowStep[];
  getApprovalAuthority(): ApprovalLevel;
  getCompletionTargetMinutes(): number;
  getRetryPolicy(): RetryConfiguration;
}
