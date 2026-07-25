// src/application/use-cases/generate-rbi-inspection-report.use-case.spec.ts
import {
  AuditQueryPort,
  GenerateRbiInspectionReportUseCase,
} from './generate-rbi-inspection-report.use-case';
import { AuditEvent, AuditActorType } from '../../domain/entities/audit-event.entity';
import { it, expect, describe } from '@jest/globals';

function makeEvent(eventType: string, customerId: string): AuditEvent {
  return AuditEvent.create({
    eventId: `evt-${Math.random()}`,
    customerId,
    eventType,
    eventVersion: 1,
    actorType: AuditActorType.SYSTEM,
    actorId: 'system',
    correlationId: 'corr-001',
    eventPayload: {},
    previousEventHash: null,
  });
}

describe('GenerateRbiInspectionReportUseCase', () => {
  it('produces one report entry per requested customer', async () => {
    const auditQuery: AuditQueryPort = {
      findByCustomer: jest.fn().mockResolvedValue([]),
      verifyChainIntegrity: jest.fn().mockResolvedValue({ valid: true, brokenAtEventId: null }),
    };
    const useCase = new GenerateRbiInspectionReportUseCase(auditQuery);
    const report = await useCase.execute(['cust-1', 'cust-2']);
    expect(report.entries).toHaveLength(2);
    expect(report.customerCount).toBe(2);
  });

  it('includes the full event list and correct event count per customer', async () => {
    const auditQuery: AuditQueryPort = {
      findByCustomer: jest
        .fn()
        .mockResolvedValue([
          makeEvent('KycInitiated', 'cust-1'),
          makeEvent('KycApproved', 'cust-1'),
        ]),
      verifyChainIntegrity: jest.fn().mockResolvedValue({ valid: true, brokenAtEventId: null }),
    };
    const useCase = new GenerateRbiInspectionReportUseCase(auditQuery);
    const report = await useCase.execute(['cust-1']);
    expect(report.entries[0].eventCount).toBe(2);
    expect(report.entries[0].events.map((e) => e.eventType)).toEqual([
      'KycInitiated',
      'KycApproved',
    ]);
  });

  it('flags a broken chain in the report entry', async () => {
    const auditQuery: AuditQueryPort = {
      findByCustomer: jest.fn().mockResolvedValue([makeEvent('KycInitiated', 'cust-1')]),
      verifyChainIntegrity: jest
        .fn()
        .mockResolvedValue({ valid: false, brokenAtEventId: 'evt-tampered' }),
    };
    const useCase = new GenerateRbiInspectionReportUseCase(auditQuery);
    const report = await useCase.execute(['cust-1']);
    expect(report.entries[0].chainValid).toBe(false);
    expect(report.entries[0].brokenAtEventId).toBe('evt-tampered');
  });

  it('handles an empty customerIds list without error', async () => {
    const auditQuery: AuditQueryPort = {
      findByCustomer: jest.fn(),
      verifyChainIntegrity: jest.fn(),
    };
    const useCase = new GenerateRbiInspectionReportUseCase(auditQuery);
    const report = await useCase.execute([]);
    expect(report.entries).toHaveLength(0);
  });
});
