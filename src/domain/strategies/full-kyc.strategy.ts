// src/domain/strategies/full-kyc.strategy.ts
import { KycTier } from '../value-objects/kyc-tier.enum';
import { DocumentType } from '../value-objects/document-type.enum';
import { VendorType } from '../../application/ports/kyc-vendor.port';
import { WorkflowConfigYaml } from '../../application/workflow-engine/workflow-config.schema';
import { loadWorkflowConfig } from '../../application/workflow-engine/workflow-config.loader';
import {
  ApprovalLevel,
  DocumentRequirement,
  RetryConfiguration,
  VerificationStrategy,
  WorkflowStep,
} from './verification-strategy.interface';

/** Owns config/workflows/full-kyc.yml — see VerificationStrategy for how this fits into the runtime. */
export class FullKycStrategy implements VerificationStrategy {
  readonly tier = KycTier.FULL;
  private cachedConfig: WorkflowConfigYaml | null = null;

  constructor(private readonly configPath: string = 'config/workflows/full-kyc.yml') {}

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
    return [
      { stepName: 'ckyc-search', vendorType: VendorType.CKYC, order: 1 },
      {
        stepName: 'digilocker-fetch',
        vendorType: VendorType.DIGILOCKER,
        order: 2,
        parallelGroup: 'docs',
      },
      {
        stepName: 'full-aml-screen',
        vendorType: VendorType.AML_SCREENING,
        order: 3,
      },
      {
        stepName: 'ckyc-upload',
        vendorType: VendorType.CKYC,
        order: 4,
        guardExpression: 'isFreshKyc',
      },
    ];
  }

  getApprovalAuthority(): ApprovalLevel {
    return this.getWorkflowConfig().approvalAuthority;
  }

  getCompletionTargetMinutes(): number {
    return this.getWorkflowConfig().targetCompletionMinutes;
  }

  getRetryPolicy(): RetryConfiguration {
    return {
      maxRetries: 2,
      initialDelayMs: 2000,
      backoffMultiplier: 2,
      maxDelayMs: 10000,
    };
  }
}
