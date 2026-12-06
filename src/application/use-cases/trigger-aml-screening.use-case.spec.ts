// src/application/use-cases/trigger-aml-screening.use-case.spec.ts
import { TriggerAmlScreeningUseCase } from './trigger-aml-screening.use-case';
import { InMemoryAuditTrail } from '../../infrastructure/audit/in-memory-audit-trail';
import { VendorAdapterFactory } from '../../infrastructure/vendors/vendor-adapter.factory';
import { VendorInitiationResult } from '../ports/kyc-vendor.port';
import { AuditActorType } from '../../domain/entities/audit-event.entity';
import { expect, describe, it } from '@jest/globals';

function makeVendorFactory(initiateResult: VendorInitiationResult) {
  return {
    getAdapter: jest
      .fn()
      .mockReturnValue({ initiateVerification: jest.fn().mockResolvedValue(initiateResult) }),
  } as unknown as VendorAdapterFactory;
}

const actorFields = {
  actorId: 'system',
  actorType: AuditActorType.SYSTEM,
  correlationId: 'corr-001',
};

describe('TriggerAmlScreeningUseCase', () => {
  it('initiates screening and returns the vendor reference ID', async () => {
    const factory = makeVendorFactory({ vendorReferenceId: 'scr-001', isAsync: false });
    const useCase = new TriggerAmlScreeningUseCase(factory, new InMemoryAuditTrail());
    const result = await useCase.execute({
      customerId: 'cust-001',
      fullName: 'Test Customer',
      dateOfBirth: '1990-01-01',
      ...actorFields,
    });
    expect(result.screeningId).toBe('scr-001');
  });

  it('records an AmlScreeningRequested audit event', async () => {
    const factory = makeVendorFactory({ vendorReferenceId: 'scr-002', isAsync: false });
    const auditTrail = new InMemoryAuditTrail();
    const useCase = new TriggerAmlScreeningUseCase(factory, auditTrail);
    await useCase.execute({
      customerId: 'cust-001',
      fullName: 'X',
      dateOfBirth: '1990-01-01',
      ...actorFields,
    });
    const events = auditTrail.getEventsForCustomer('cust-001');
    expect(events[0].toProps().eventType).toBe('AmlScreeningRequested');
  });

  it('defaults screeningType to COMBINED when not specified', async () => {
    const initiateVerification = jest
      .fn()
      .mockResolvedValue({ vendorReferenceId: 'scr-003', isAsync: false });
    const factory = {
      getAdapter: jest.fn().mockReturnValue({ initiateVerification }),
    } as unknown as VendorAdapterFactory;
    const useCase = new TriggerAmlScreeningUseCase(factory, new InMemoryAuditTrail());
    await useCase.execute({
      customerId: 'cust-001',
      fullName: 'X',
      dateOfBirth: '1990-01-01',
      ...actorFields,
    });
    expect(initiateVerification).toHaveBeenCalledWith(
      expect.objectContaining({ metadata: expect.objectContaining({ screeningType: 'COMBINED' }) }),
    );
  });
});
