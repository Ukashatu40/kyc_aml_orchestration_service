// src/application/use-cases/register-ongoing-monitoring.use-case.spec.ts
import { RegisterOngoingMonitoringUseCase } from './register-ongoing-monitoring.use-case';
import { InMemoryAuditTrail } from '../../infrastructure/audit/in-memory-audit-trail';
import { AuditActorType } from '../../domain/entities/audit-event.entity';
import { VendorAdapterFactory } from '../../infrastructure/vendors/vendor-adapter.factory';
import { expect, describe, it } from '@jest/globals';

describe('RegisterOngoingMonitoringUseCase', () => {
  it('registers monitoring and returns the webhook ID', async () => {
    const factory = {
      getAdapter: jest.fn().mockReturnValue({
        registerOngoingMonitoring: jest.fn().mockResolvedValue({ monitoringWebhookId: 'mon-001' }),
      }),
    } as unknown as VendorAdapterFactory;
    const useCase = new RegisterOngoingMonitoringUseCase(factory, new InMemoryAuditTrail());
    const result = await useCase.execute({
      customerId: 'cust-001',
      actorId: 'system',
      actorType: AuditActorType.SYSTEM,
      correlationId: 'corr-001',
    });
    expect(result.monitoringWebhookId).toBe('mon-001');
  });

  it('records an OngoingMonitoringRegistered audit event', async () => {
    const factory = {
      getAdapter: jest.fn().mockReturnValue({
        registerOngoingMonitoring: jest.fn().mockResolvedValue({ monitoringWebhookId: 'mon-002' }),
      }),
    } as unknown as VendorAdapterFactory;
    const auditTrail = new InMemoryAuditTrail();
    const useCase = new RegisterOngoingMonitoringUseCase(factory, auditTrail);
    await useCase.execute({
      customerId: 'cust-001',
      actorId: 'system',
      actorType: AuditActorType.SYSTEM,
      correlationId: 'corr-001',
    });
    const events = auditTrail.getEventsForCustomer('cust-001');
    expect(events[0].toProps().eventType).toBe('OngoingMonitoringRegistered');
  });
});
