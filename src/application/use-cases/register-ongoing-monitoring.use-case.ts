// src/application/use-cases/register-ongoing-monitoring.use-case.ts
import { AuditActorType } from '../../domain/entities/audit-event.entity';
import { VendorType } from '../ports/kyc-vendor.port';
import { AuditTrailPort } from '../ports/audit-trail.port';
import { VendorAdapterFactory } from '../../infrastructure/vendors/vendor-adapter.factory';
import { AmlScreeningAdapter } from '../../infrastructure/vendors/aml-screening/aml-screening.adapter';

export interface RegisterOngoingMonitoringCommand {
  customerId: string;
  actorId: string;
  actorType: AuditActorType;
  correlationId: string;
}

/** POST /api/v1/aml/monitor/{customerId} — registers a customer for ongoing AML monitoring, per the FULL/EDD tier's ongoingMonitoring workflow config field. */
export class RegisterOngoingMonitoringUseCase {
  constructor(
    private readonly vendorFactory: VendorAdapterFactory,
    private readonly auditTrail: AuditTrailPort,
  ) {}

  async execute(
    command: RegisterOngoingMonitoringCommand,
  ): Promise<{ monitoringWebhookId: string }> {
    const adapter = this.vendorFactory.getAdapter(VendorType.AML_SCREENING) as AmlScreeningAdapter;
    const result = await adapter.registerOngoingMonitoring(command.customerId);

    await this.auditTrail.recordEvent({
      customerId: command.customerId,
      eventType: 'OngoingMonitoringRegistered',
      actorType: command.actorType,
      actorId: command.actorId,
      correlationId: command.correlationId,
      eventPayload: { monitoringWebhookId: result.monitoringWebhookId },
    });

    return result;
  }
}
