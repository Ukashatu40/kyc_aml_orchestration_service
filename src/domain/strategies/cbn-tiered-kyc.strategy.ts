// src/domain/strategies/cbn-tiered-kyc.strategy.ts
import { KycTier } from '../value-objects/kyc-tier.enum';
import { WorkflowConfigYaml } from '../../application/workflow-engine/workflow-config.schema';
import { loadWorkflowConfig } from '../../application/workflow-engine/workflow-config.loader';
import { VendorType } from '../../application/ports/kyc-vendor.port';
import {
  ApprovalLevel,
  DocumentRequirement,
  RetryConfiguration,
  VerificationStrategy,
  WorkflowStep,
} from './verification-strategy.interface';

const CONFIG_PATH_BY_TIER: Partial<Record<KycTier, string>> = {
  [KycTier.CBN_TIER_1]: 'config/workflows/cbn-tier-1.yml',
  [KycTier.CBN_TIER_2]: 'config/workflows/cbn-tier-2.yml',
  [KycTier.CBN_TIER_3]: 'config/workflows/cbn-tier-3.yml',
};

/**
 * One VerificationStrategy implementation parametrized by which CBN tier it
 * represents, rather than three near-duplicate classes — demonstrates the
 * Strategy Pattern extending to a second jurisdiction via a new class +
 * three YAML files, with zero changes to WorkflowEngine, WorkflowConfigYaml,
 * or the MinimumKyc/FullKyc/EddStrategy classes (see ADR-008).
 *
 * Unlike the three India strategies (which keep hand-maintained
 * getVerificationSteps()/getRetryPolicy() summaries for historical
 * continuity with Day 1), this class derives every method directly from
 * its loaded config — there is no legacy summary to preserve, so deriving
 * is simply less code, not just more consistent.
 */
export class CbnTieredKycStrategy implements VerificationStrategy {
  readonly tier: KycTier;
  private cachedConfig: WorkflowConfigYaml | null = null;
  private readonly configPath: string;

  constructor(
    tier: KycTier.CBN_TIER_1 | KycTier.CBN_TIER_2 | KycTier.CBN_TIER_3,
    configPath?: string,
  ) {
    this.tier = tier;
    this.configPath = configPath ?? CONFIG_PATH_BY_TIER[tier]!;
  }

  getWorkflowConfig(): WorkflowConfigYaml {
    if (!this.cachedConfig) {
      this.cachedConfig = loadWorkflowConfig(this.configPath);
    }
    return this.cachedConfig;
  }

  getRequiredDocuments(): DocumentRequirement[] {
    return this.getWorkflowConfig().requiredDocuments;
  }

  getVerificationSteps(): WorkflowStep[] {
    return this.getWorkflowConfig()
      .steps.filter((step) => step.vendorType !== null)
      .map((step) => ({
        stepName: step.stepName,
        vendorType: step.vendorType as VendorType,
        order: step.order,
        parallelGroup: step.parallelGroup ?? undefined,
        guardExpression: step.guardExpression ?? undefined,
      }));
  }

  getApprovalAuthority(): ApprovalLevel {
    return this.getWorkflowConfig().approvalAuthority;
  }

  getCompletionTargetMinutes(): number {
    return this.getWorkflowConfig().targetCompletionMinutes;
  }

  getRetryPolicy(): RetryConfiguration {
    const stepWithRetry = this.getWorkflowConfig().steps.find((step) => step.retryPolicy);
    return (
      stepWithRetry?.retryPolicy ?? {
        maxRetries: 3,
        initialDelayMs: 1000,
        backoffMultiplier: 2,
        maxDelayMs: 8000,
      }
    );
  }
}
