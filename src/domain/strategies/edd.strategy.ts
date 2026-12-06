// src/domain/strategies/edd.strategy.ts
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

/** Owns config/workflows/edd.yml — see VerificationStrategy for how this fits into the runtime. */
export class EddStrategy implements VerificationStrategy {
  readonly tier = KycTier.EDD;
  private cachedConfig: WorkflowConfigYaml | null = null;

  constructor(private readonly configPath: string = 'config/workflows/edd.yml') {}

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
        stepName: 'video-kyc-session',
        vendorType: VendorType.VIDEO_KYC,
        order: 3,
      },
      {
        stepName: 'full-aml-screen-adverse-media',
        vendorType: VendorType.AML_SCREENING,
        order: 4,
      },
      {
        stepName: 'ongoing-monitoring-register',
        vendorType: VendorType.AML_SCREENING,
        order: 5,
      },
      { stepName: 'ckyc-upload', vendorType: VendorType.CKYC, order: 6 },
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
      initialDelayMs: 1000,
      backoffMultiplier: 2,
      maxDelayMs: 5000,
    };
  }
}
