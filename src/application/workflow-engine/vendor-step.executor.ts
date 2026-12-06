// src/application/workflow-engine/vendor-step.executor.ts
import { VendorAdapterFactory } from '../../infrastructure/vendors/vendor-adapter.factory';
import { KycTier } from '../../domain/value-objects/kyc-tier.enum';
import { DocumentType } from '../../domain/value-objects/document-type.enum';
import { VendorVerificationResult, VerificationContext } from '../ports/kyc-vendor.port';
import { WorkflowExecutionContext, WorkflowStepExecutor } from './workflow-engine.types';
import { WorkflowStepYaml } from './workflow-config.schema';
import { MetricsRegistry } from '../../infrastructure/monitoring/metrics.registry';
import { VendorNormalisedError } from '../ports/internal-error';

export class VendorStepExecutor implements WorkflowStepExecutor {
  constructor(
    private readonly vendorFactory: VendorAdapterFactory,
    private readonly metrics?: MetricsRegistry, // optional, same non-breaking pattern
  ) {}

  async executeVendorStep(
    step: WorkflowStepYaml,
    context: WorkflowExecutionContext,
  ): Promise<VendorVerificationResult> {
    if (!step.vendorType) {
      throw new Error(
        `executeVendorStep called for step "${step.stepName}" with no vendorType — manual steps must never reach this executor`,
      );
    }

    const adapter = this.vendorFactory.getAdapter(step.vendorType);
    const start = Date.now();
    try {
      // A step that names documentTypes is run once per document; otherwise once.
      const documentTypes: Array<DocumentType | undefined> = step.documentTypes?.length
        ? step.documentTypes
        : [undefined];
      const results: VendorVerificationResult[] = [];

      for (const documentType of documentTypes) {
        const verificationContext: VerificationContext = {
          customerId: context.customerId,
          requestId: context.requestId,
          tier: (context.metadata.tier as KycTier) ?? KycTier.MINIMUM,
          documentType,
          metadata: context.metadata,
        };
        const initiation = await adapter.initiateVerification(verificationContext);

        if (step.isAsync && initiation.isAsync) {
          this.recordDuration(step.vendorType, 'initiate', start);
          return {
            vendorReferenceId: initiation.vendorReferenceId,
            success: true,
            normalisedData: { awaitingCallback: true },
          };
        }
        results.push(await adapter.fetchResult(initiation.vendorReferenceId));
      }

      this.recordDuration(step.vendorType, 'fetchResult', start);
      return results.length === 1 ? results[0] : this.combine(results);
    } catch (err) {
      this.recordDuration(step.vendorType, 'error', start);
      if (err instanceof VendorNormalisedError) {
        this.metrics?.vendorErrorTotal.inc({
          vendor: step.vendorType,
          error_category: err.category,
        });
      }
      throw err;
    }
  }

  /** One result for a multi-document step: it succeeds only if every document did. */
  private combine(results: VendorVerificationResult[]): VendorVerificationResult {
    return {
      vendorReferenceId: results.map((r) => r.vendorReferenceId).join(','),
      success: results.every((r) => r.success),
      normalisedData: { documents: results.map((r) => r.normalisedData) },
    };
  }

  private recordDuration(vendorType: string, operation: string, start: number): void {
    this.metrics?.vendorRequestDurationSeconds.observe(
      { vendor: vendorType, operation },
      (Date.now() - start) / 1000,
    );
  }
}
