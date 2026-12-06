// src/application/use-cases/classify-aml-batch.use-case.spec.ts
import { ClassifyAmlBatchUseCase, AmlBatchMatchInput } from './classify-aml-batch.use-case';
import { InMemoryAuditTrail } from '../../infrastructure/audit/in-memory-audit-trail';
import { InMemoryNotification } from '../../infrastructure/notification/in-memory-notification';
import { InMemoryStrPreparationTaskRepository } from '../../infrastructure/persistence/in-memory-str-preparation-task-repository';
import { Customer } from '../../domain/entities/customer.entity';
import { CustomerRepositoryPort } from '../ports/customer-repository.port';
import { AmlMatchRepositoryPort } from './dispose-aml-alert.use-case';
import { KycTier } from '../../domain/value-objects/kyc-tier.enum';
import { Jurisdiction } from '../../domain/value-objects/jurisdiction.enum';
import { VerificationStatus } from '../../domain/value-objects/verification-status.enum';
import { RiskScore } from '../../domain/value-objects/risk-score.vo';
import { AuditActorType } from '../../domain/entities/audit-event.entity';
import { it, expect, describe } from '@jest/globals';

class FakeCustomerRepo implements CustomerRepositoryPort {
  private map = new Map<string, Customer>();
  seed(c: Customer) {
    this.map.set(c.customerId, c);
  }
  save(c: Customer) {
    this.map.set(c.customerId, c);
    return Promise.resolve();
  }
  findById(id: string) {
    return Promise.resolve(this.map.get(id) ?? null);
  }
  findByExternalId() {
    return Promise.resolve(null);
  }
  findByCkycKin() {
    return Promise.resolve(null);
  }
  findDueForReVerification() {
    return Promise.resolve([]);
  }
}

class FakeAmlMatchRepo implements AmlMatchRepositoryPort {
  public dispositions: unknown[] = [];
  public recorded: Array<{ matchId: string; disposition: string }> = [];
  findMatchById() {
    return Promise.resolve(null);
  }
  recordMatch(match: { matchId: string; disposition: string }) {
    this.recorded.push(match);
    return Promise.resolve();
  }
  listMatches() {
    return Promise.resolve({ items: [], page: 1, pageSize: 25, total: 0 });
  }
  saveDisposition(params: unknown) {
    this.dispositions.push(params);
    return Promise.resolve();
  }
}

function makeCustomer(id: string): Customer {
  return Customer.create({
    customerId: id,
    externalId: `ext-${id}`,
    fullNameEncrypted: Buffer.from('x'),
    dateOfBirthEncrypted: Buffer.from('x'),
    kycTier: KycTier.FULL,
    kycStatus: VerificationStatus.VERIFIED,
    riskScore: RiskScore.create(20),
    riskFactors: {
      productType: 0,
      transactionAnomaly: 0,
      jurisdictionalRisk: 0,
      pepStatus: 0,
      amlResults: 0,
    },
    ckycKin: null,
    lastVerifiedAt: null,
    nextVerificationDue: null,
  });
}

const actorFields = {
  actorId: 'system',
  actorType: AuditActorType.SYSTEM,
  correlationId: 'corr-001',
};

function makeUseCase(
  customerRepo: FakeCustomerRepo,
  amlRepo = new FakeAmlMatchRepo(),
  auditTrail = new InMemoryAuditTrail(),
  notifications = new InMemoryNotification(),
) {
  return {
    useCase: new ClassifyAmlBatchUseCase(
      customerRepo,
      amlRepo,
      auditTrail,
      notifications,
      new InMemoryStrPreparationTaskRepository(),
    ),
    amlRepo,
    auditTrail,
    notifications,
  };
}

describe('ClassifyAmlBatchUseCase', () => {
  describe('false positive classification', () => {
    it('automatically clears a low-confidence match with system-generated justification', async () => {
      const customerRepo = new FakeCustomerRepo();
      customerRepo.seed(makeCustomer('cust-fp'));
      const { useCase, amlRepo } = makeUseCase(customerRepo);
      const result = await useCase.execute({
        matches: [
          {
            matchId: 'm1',
            customerId: 'cust-fp',
            matchedName: 'Common Name',
            matchedList: 'OFAC',
            matchConfidencePercent: 32,
          },
        ],
        ...actorFields,
      });
      expect(result.results[0].disposition).toBe('CLEARED');
      expect(result.results[0].justification).toContain('below threshold of 80%');
      expect(amlRepo.dispositions).toHaveLength(1);
    });

    it('does not freeze the account or create an STR task for a false positive', async () => {
      const customerRepo = new FakeCustomerRepo();
      customerRepo.seed(makeCustomer('cust-fp'));
      const { useCase } = makeUseCase(customerRepo);
      const result = await useCase.execute({
        matches: [
          {
            matchId: 'm1',
            customerId: 'cust-fp',
            matchedName: 'X',
            matchedList: 'OFAC',
            matchConfidencePercent: 32,
          },
        ],
        ...actorFields,
      });
      expect(result.results[0].strTaskId).toBeNull();
      const customer = await customerRepo.findById('cust-fp');
      expect(customer!.kycStatus).not.toBe('SUSPENDED');
    });
  });

  describe('true match classification', () => {
    it('freezes the account (transitions to SUSPENDED)', async () => {
      const customerRepo = new FakeCustomerRepo();
      customerRepo.seed(makeCustomer('cust-true'));
      const { useCase } = makeUseCase(customerRepo);
      await useCase.execute({
        matches: [
          {
            matchId: 'm1',
            customerId: 'cust-true',
            matchedName: 'Exact Match',
            matchedList: 'UNSC',
            matchConfidencePercent: 96,
          },
        ],
        ...actorFields,
      });
      const customer = await customerRepo.findById('cust-true');
      expect(customer!.kycStatus).toBe(VerificationStatus.SUSPENDED);
    });

    it('creates an STR preparation task', async () => {
      const customerRepo = new FakeCustomerRepo();
      customerRepo.seed(makeCustomer('cust-true'));
      const { useCase } = makeUseCase(customerRepo);
      const result = await useCase.execute({
        matches: [
          {
            matchId: 'm1',
            customerId: 'cust-true',
            matchedName: 'X',
            matchedList: 'UNSC',
            matchConfidencePercent: 96,
          },
        ],
        ...actorFields,
      });
      expect(result.results[0].strTaskId).toBeTruthy();
    });

    it('sends a compliance/MLRO notification', async () => {
      const customerRepo = new FakeCustomerRepo();
      customerRepo.seed(makeCustomer('cust-true'));
      const { useCase, notifications } = makeUseCase(customerRepo);
      await useCase.execute({
        matches: [
          {
            matchId: 'm1',
            customerId: 'cust-true',
            matchedName: 'X',
            matchedList: 'UNSC',
            matchConfidencePercent: 96,
          },
        ],
        ...actorFields,
      });
      expect(notifications.sent.some((n) => n.templateId === 'aml-true-match-escalation')).toBe(
        true,
      );
    });

    it('escalates disposition with justification', async () => {
      const customerRepo = new FakeCustomerRepo();
      customerRepo.seed(makeCustomer('cust-true'));
      const { useCase } = makeUseCase(customerRepo);
      const result = await useCase.execute({
        matches: [
          {
            matchId: 'm1',
            customerId: 'cust-true',
            matchedName: 'X',
            matchedList: 'UNSC',
            matchConfidencePercent: 96,
          },
        ],
        ...actorFields,
      });
      expect(result.results[0].disposition).toBe('ESCALATED');
      expect(result.results[0].justification).toContain(
        'escalated for immediate compliance review',
      );
    });
  });

  describe('ambiguous classification', () => {
    it('routes to UNDER_REVIEW with no automatic disposition', async () => {
      const customerRepo = new FakeCustomerRepo();
      customerRepo.seed(makeCustomer('cust-ambig'));
      const { useCase, amlRepo } = makeUseCase(customerRepo);
      const result = await useCase.execute({
        matches: [
          {
            matchId: 'm1',
            customerId: 'cust-ambig',
            matchedName: 'X',
            matchedList: 'OFAC',
            matchConfidencePercent: 85,
          },
        ],
        ...actorFields,
      });
      expect(result.results[0].disposition).toBe('UNDER_REVIEW');
      expect(result.results[0].justification).toBeNull();
      expect(amlRepo.dispositions).toHaveLength(0); // no disposition saved — requires human judgment
    });

    it('does not freeze the account for an ambiguous match', async () => {
      const customerRepo = new FakeCustomerRepo();
      customerRepo.seed(makeCustomer('cust-ambig'));
      const { useCase } = makeUseCase(customerRepo);
      await useCase.execute({
        matches: [
          {
            matchId: 'm1',
            customerId: 'cust-ambig',
            matchedName: 'X',
            matchedList: 'OFAC',
            matchConfidencePercent: 85,
          },
        ],
        ...actorFields,
      });
      const customer = await customerRepo.findById('cust-ambig');
      expect(customer!.kycStatus).not.toBe(VerificationStatus.SUSPENDED);
    });
  });

  describe('Scenario B4.2 full reproduction — 47 matches, 42/4/1 split', () => {
    it('correctly classifies the full batch matching the spec exact counts', async () => {
      const customerRepo = new FakeCustomerRepo();
      const matches: AmlBatchMatchInput[] = [];

      for (let i = 0; i < 42; i++) {
        const id = `cust-fp-${i}`;
        customerRepo.seed(makeCustomer(id));
        matches.push({
          matchId: `m-fp-${i}`,
          customerId: id,
          matchedName: 'Common Name',
          matchedList: 'OFAC',
          matchConfidencePercent: 30 + (i % 10),
        });
      }
      for (let i = 0; i < 4; i++) {
        const id = `cust-true-${i}`;
        customerRepo.seed(makeCustomer(id));
        matches.push({
          matchId: `m-true-${i}`,
          customerId: id,
          matchedName: 'Exact Match',
          matchedList: 'UNSC',
          matchConfidencePercent: 96 + i,
        });
      }
      const ambigId = 'cust-ambig-0';
      customerRepo.seed(makeCustomer(ambigId));
      matches.push({
        matchId: 'm-ambig-0',
        customerId: ambigId,
        matchedName: 'Partial Match',
        matchedList: 'OFAC',
        matchConfidencePercent: 85,
      });

      const { useCase } = makeUseCase(customerRepo);
      const result = await useCase.execute({ matches, ...actorFields });

      expect(result.totalMatches).toBe(47);
      expect(result.falsePositiveCount).toBe(42);
      expect(result.trueMatchCount).toBe(4);
      expect(result.ambiguousCount).toBe(1);
    });

    it('updates risk scores for all classified customers except unaffected false positives', async () => {
      const customerRepo = new FakeCustomerRepo();
      customerRepo.seed(makeCustomer('cust-true-0'));
      const { useCase } = makeUseCase(customerRepo);
      await useCase.execute({
        matches: [
          {
            matchId: 'm1',
            customerId: 'cust-true-0',
            matchedName: 'X',
            matchedList: 'UNSC',
            matchConfidencePercent: 97,
          },
        ],
        ...actorFields,
      });
      const customer = await customerRepo.findById('cust-true-0');
      expect(customer!.riskScore.getValue()).toBeGreaterThan(20); // started at 20, true-match delta applied
    });
  });

  describe('audit trail completeness', () => {
    it('records a distinct audit event for each of the three classifications', async () => {
      const customerRepo = new FakeCustomerRepo();
      customerRepo.seed(makeCustomer('c1'));
      customerRepo.seed(makeCustomer('c2'));
      customerRepo.seed(makeCustomer('c3'));
      const { useCase, auditTrail } = makeUseCase(customerRepo);
      await useCase.execute({
        matches: [
          {
            matchId: 'm1',
            customerId: 'c1',
            matchedName: 'X',
            matchedList: 'OFAC',
            matchConfidencePercent: 30,
          },
          {
            matchId: 'm2',
            customerId: 'c2',
            matchedName: 'X',
            matchedList: 'UNSC',
            matchConfidencePercent: 97,
          },
          {
            matchId: 'm3',
            customerId: 'c3',
            matchedName: 'X',
            matchedList: 'OFAC',
            matchConfidencePercent: 85,
          },
        ],
        ...actorFields,
      });
      expect(
        auditTrail
          .getEventsForCustomer('c1')
          .some((e) => e.toProps().eventType === 'AmlAlertCleared'),
      ).toBe(true);
      expect(
        auditTrail
          .getEventsForCustomer('c2')
          .some((e) => e.toProps().eventType === 'AmlAlertEscalated'),
      ).toBe(true);
      expect(
        auditTrail
          .getEventsForCustomer('c3')
          .some((e) => e.toProps().eventType === 'AmlAlertUnderReview'),
      ).toBe(true);
    });
  });

  describe('STR reporting authority by jurisdiction', () => {
    it.each([
      [Jurisdiction.INDIA, 'FIU-IND'],
      [Jurisdiction.NIGERIA, 'NFIU'],
    ])("files a %s customer's STR task with %s", async (jurisdiction, expectedAuthority) => {
      const customerRepo = new FakeCustomerRepo();
      customerRepo.seed(
        Customer.create({
          ...makeCustomer('cust-j').toProps(),
          jurisdiction,
        }),
      );
      const strRepo = new InMemoryStrPreparationTaskRepository();
      const useCase = new ClassifyAmlBatchUseCase(
        customerRepo,
        new FakeAmlMatchRepo(),
        new InMemoryAuditTrail(),
        new InMemoryNotification(),
        strRepo,
      );
      await useCase.execute({
        matches: [
          {
            matchId: 'm-j',
            customerId: 'cust-j',
            matchedName: 'X',
            matchedList: 'UNSC',
            matchConfidencePercent: 96,
          },
        ],
        ...actorFields,
      });
      expect(strRepo.findAll()[0].reportingAuthority).toBe(expectedAuthority);
    });
  });
});
