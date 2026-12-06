// src/api/audit/audit.controller.spec.ts
import { AuditController } from './audit.controller';
import { PrismaAuditEventRepository } from '../../infrastructure/audit/prisma-audit-event.repository';
import { it, expect, describe } from '@jest/globals';
import { InMemoryVerificationStepRepository } from '../../infrastructure/persistence/in-memory-verification-step-repository';

function makeMockRepo(): PrismaAuditEventRepository {
  return {
    findByCustomer: jest.fn().mockResolvedValue([]),
    findByCustomerPage: jest.fn().mockResolvedValue({ events: [], total: 0 }),
    verifyChainIntegrity: jest.fn().mockResolvedValue({ valid: true, brokenAtEventId: null }),
  } as unknown as PrismaAuditEventRepository;
}

describe('AuditController', () => {
  it('returns the customer audit trail with an event count', async () => {
    const repo = makeMockRepo();
    const controller = new AuditController(repo, new InMemoryVerificationStepRepository());
    const result = await controller.getCustomerAuditTrail('cust-001', { page: 1, pageSize: 25 });
    expect(result.customerId).toBe('cust-001');
    expect(result.eventCount).toBe(0);
  });

  it('returns hash chain verification result', async () => {
    const repo = makeMockRepo();
    const controller = new AuditController(repo, new InMemoryVerificationStepRepository());
    const result = await controller.verifyChain('cust-001');
    expect(result.valid).toBe(true);
  });

  it('generates an RBI inspection report for multiple customers', async () => {
    const repo = makeMockRepo();
    const controller = new AuditController(repo, new InMemoryVerificationStepRepository());
    const report = await controller.generateRbiReport({ customerIds: ['cust-001', 'cust-002'] });
    expect(report.customerCount).toBe(2);
  });
});
