// src/domain/strategies/minimum-kyc.strategy.ts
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

/** Owns config/workflows/minimum-kyc.yml — see VerificationStrategy for how this fits into the runtime. */
export class MinimumKycStrategy implements VerificationStrategy {
  readonly tier = KycTier.MINIMUM;
  private cachedConfig: WorkflowConfigYaml | null = null;

  constructor(private readonly configPath: string = 'config/workflows/minimum-kyc.yml') {}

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
      {
        stepName: 'aadhaar-otp-fetch',
        vendorType: VendorType.DIGILOCKER,
        order: 1,
      },
      {
        stepName: 'basic-name-screen',
        vendorType: VendorType.AML_SCREENING,
        order: 2,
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
      maxRetries: 3,
      initialDelayMs: 1000,
      backoffMultiplier: 2,
      maxDelayMs: 8000,
    };
  }
}
