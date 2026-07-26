// src/application/use-cases/trigger-aml-screening.use-case.ts
import { randomUUID } from 'crypto';
import { AuditActorType } from '../../domain/entities/audit-event.entity';
import { VendorType } from '../ports/kyc-vendor.port';
import { AuditTrailPort } from '../ports/audit-trail.port';
import { VendorAdapterFactory } from '../../infrastructure/vendors/vendor-adapter.factory';

export class TriggerAmlScreeningCustomerNotFoundError extends Error {
  constructor(customerId: string) {
    super(`No customer found with ID ${customerId}`);
    this.name = 'TriggerAmlScreeningCustomerNotFoundError';
  }
}

export interface TriggerAmlScreeningCommand {
  customerId: string;
  fullName: string;
  dateOfBirth: string;
  nationality?: string;
  screeningType?: 'SANCTIONS' | 'PEP' | 'ADVERSE_MEDIA' | 'COMBINED';
  actorId: string;
  actorType: AuditActorType;
  correlationId: string;
}

export interface TriggerAmlScreeningResult {
  screeningId: string;
  isAsync: boolean;
}

/**
 * Standalone AML screening trigger — POST /api/v1/aml/screen. Distinct
 * from the AML screening step embedded inside a KYC workflow
 * (WorkflowEngine's full-aml-screen step): this endpoint lets an operator
 * or an automated re-screening job initiate a screening independent of
 * an active VerificationRequest, e.g. for the ongoing-monitoring re-check
 * scenario or an ad-hoc compliance-driven screen.
 */
export class TriggerAmlScreeningUseCase {
  constructor(
    private readonly vendorFactory: VendorAdapterFactory,
    private readonly auditTrail: AuditTrailPort,
  ) {}

  async execute(command: TriggerAmlScreeningCommand): Promise<TriggerAmlScreeningResult> {
    const adapter = this.vendorFactory.getAdapter(VendorType.AML_SCREENING);
    const result = await adapter.initiateVerification({
      customerId: command.customerId,
      requestId: randomUUID(),
      tier: 'FULL' as never, // screening is tier-agnostic here; VerificationContext requires the field but AmlScreeningAdapter doesn't branch on it
      metadata: {
        fullName: command.fullName,
        dateOfBirth: command.dateOfBirth,
        nationality: command.nationality,
        screeningType: command.screeningType ?? 'COMBINED',
      },
    });

    await this.auditTrail.recordEvent({
      customerId: command.customerId,
      eventType: 'AmlScreeningRequested',
      actorType: command.actorType,
      actorId: command.actorId,
      correlationId: command.correlationId,
      eventPayload: {
        screeningId: result.vendorReferenceId,
        screeningType: command.screeningType ?? 'COMBINED',
      },
    });

    return { screeningId: result.vendorReferenceId, isAsync: result.isAsync };
  }
}
