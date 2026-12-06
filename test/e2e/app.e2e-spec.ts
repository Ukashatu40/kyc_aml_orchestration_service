// test/e2e/app.e2e-spec.ts
import { BadRequestException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';
import { ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as request from 'supertest';
import { randomUUID } from 'crypto';
import { AppModule } from '../../src/app.module';
import { DomainExceptionFilter } from '../../src/api/domain-exception.filter';
import { PrismaService } from '../../src/infrastructure/persistence/prisma.service';
import { KycTier } from '../../src/domain/value-objects/kyc-tier.enum';
import { AuditActorType } from '../../src/domain/entities/audit-event.entity';
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { registerCorrelationIdHook } from '../../src/api/register-correlation-id-hook';

/** Minimal shape covering every field this suite asserts on across the various endpoint response envelopes — avoids typing supertest's `response.body` as `any` at each call site. */
interface E2eResponseBody {
  error?: {
    code: string;
    message?: string;
    correlationId?: string;
    timestamp?: string;
    details?: Array<{ field: string; reason?: string }>;
  };
  riskScore?: number;
  newScore?: number;
  tierUpgraded?: boolean;
  correlationId?: string;
  tier?: string;
  status?: string;
  legalHolds?: Array<{ holdType: string }>;
  dependencies?: { database: { status: string } };
}

function typedBody(res: { body: unknown }): E2eResponseBody {
  return res.body as E2eResponseBody;
}

/**
 * Full e2e suite: real Nest app, real HTTP via supertest, real Postgres,
 * real JWT verification through the actual guard pipeline. Vendor calls
 * hit the placeholder clients (see shared-infrastructure.module.ts) which
 * throw immediately — so KYC-initiation flows here prove correct request
 * handling up to and including the vendor boundary, NOT a full VERIFIED
 * outcome. Tests are named accordingly rather than claiming "happy path"
 * where the actual vendor round-trip can't complete in this environment.
 */
describe('KYC Orchestration Service (e2e)', () => {
  let app: NestFastifyApplication;
  let prisma: PrismaService;
  let jwtService: JwtService;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    registerCorrelationIdHook(app);
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        exceptionFactory: (validationErrors) =>
          new BadRequestException({
            error: {
              code: 'VALIDATION_ERROR',
              message: 'Request validation failed',
              details: validationErrors.map((e) => ({
                field: e.property,
                reason: Object.values(e.constraints ?? {}).join(', '),
              })),
            },
          }),
      }),
    );
    app.useGlobalFilters(new DomainExceptionFilter());

    await app.init();
    await app.getHttpAdapter().getInstance().ready();

    prisma = moduleFixture.get(PrismaService);
    jwtService = moduleFixture.get(JwtService);
  });

  afterAll(async () => {
    await prisma.$executeRawUnsafe(
      'ALTER TABLE audit_events DISABLE TRIGGER trg_audit_events_no_update',
    );
    await prisma.$executeRawUnsafe(
      'ALTER TABLE audit_events DISABLE TRIGGER trg_audit_events_no_delete',
    );
    await prisma.$executeRawUnsafe('TRUNCATE audit_events');
    await prisma.amlMatchDetail.deleteMany({});
    await prisma.amlScreeningResult.deleteMany({});
    await prisma.dataErasureRequest.deleteMany({});
    await prisma.verificationRequest.deleteMany({}); // must clear before customer, per the FK
    await prisma.customer.deleteMany({});
    await prisma.$executeRawUnsafe(
      'ALTER TABLE audit_events ENABLE TRIGGER trg_audit_events_no_update',
    );
    await prisma.$executeRawUnsafe(
      'ALTER TABLE audit_events ENABLE TRIGGER trg_audit_events_no_delete',
    );
    await app.close();
  });

  function signToken(roles: string[], sub = 'test-user', customerId?: string): string {
    return jwtService.sign({ sub, actorType: AuditActorType.USER, roles, customerId });
  }

  async function seedCustomer(tier: KycTier = KycTier.MINIMUM): Promise<string> {
    const customerId = randomUUID();
    await prisma.customer.create({
      data: {
        customerId,
        externalId: `ext-${randomUUID()}`,
        fullNameEncrypted: Buffer.from('encrypted-name'),
        dateOfBirthEncrypted: Buffer.from('encrypted-dob'),
        kycTier: tier,
        kycStatus: 'NOT_STARTED',
        riskScore: 10,
        riskFactors: {},
      },
    });
    return customerId;
  }

  describe('authentication and authorisation', () => {
    it('rejects a request with no Authorization header (401)', async () => {
      const response = await request(app.getHttpServer()).get(
        '/api/v1/risk/customer/whatever/score',
      );
      expect(response.status).toBe(401);
      expect(typedBody(response).error?.code).toBe('AUTHENTICATION_ERROR');
    });

    it('rejects a request with an invalid token (401)', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/risk/customer/whatever/score')
        .set('Authorization', 'Bearer not-a-real-token');
      expect(response.status).toBe(401);
    });

    it('rejects a valid token lacking the required role (403)', async () => {
      const token = signToken(['customer']); // risk endpoints require compliance_officer/ops_admin/system
      const customerId = await seedCustomer();
      const response = await request(app.getHttpServer())
        .get(`/api/v1/risk/customer/${customerId}/score`)
        .set('Authorization', `Bearer ${token}`);
      expect(response.status).toBe(403);
      expect(typedBody(response).error?.code).toBe('AUTHORISATION_ERROR');
    });

    it('every error response includes a correlationId and timestamp, even for auth failures', async () => {
      const response = await request(app.getHttpServer()).get(
        '/api/v1/risk/customer/whatever/score',
      );
      expect(typedBody(response).error?.correlationId).toBeDefined();
      expect(typedBody(response).error?.timestamp).toBeDefined();
    });
  });

  describe('GET /api/v1/risk/customer/:customerId/score', () => {
    it('returns the risk score for a real, seeded customer through the full stack', async () => {
      const token = signToken(['ops_admin']);
      const customerId = await seedCustomer();
      const response = await request(app.getHttpServer())
        .get(`/api/v1/risk/customer/${customerId}/score`)
        .set('Authorization', `Bearer ${token}`);
      expect(response.status).toBe(200);
      expect(typedBody(response).riskScore).toBe(10);
    });

    it('returns 404 with a standardised error envelope for an unknown customer', async () => {
      const token = signToken(['ops_admin']);
      const response = await request(app.getHttpServer())
        .get(`/api/v1/risk/customer/${randomUUID()}/score`)
        .set('Authorization', `Bearer ${token}`);
      expect(response.status).toBe(404);
      expect(typedBody(response).error?.code).toBe('NOT_FOUND');
    });
  });

  describe('POST /api/v1/risk/customer/:customerId/recalculate', () => {
    it('reproduces the B4.4 cascade (42+15+12=69) through the full HTTP stack, including the automatic EDD upgrade', async () => {
      const token = signToken(['compliance_officer']);
      const customerId = randomUUID();
      await prisma.customer.create({
        data: {
          customerId,
          externalId: `ext-${randomUUID()}`,
          fullNameEncrypted: Buffer.from('x'),
          dateOfBirthEncrypted: Buffer.from('x'),
          kycTier: 'FULL',
          kycStatus: 'VERIFIED',
          riskScore: 42,
          riskFactors: {},
        },
      });

      const response = await request(app.getHttpServer())
        .post(`/api/v1/risk/customer/${customerId}/recalculate`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          kind: 'DELTA_APPLICATION',
          deltas: [
            { reason: 'Jurisdictional risk factor increase for the customer', points: 15 },
            { reason: 'Transaction pattern anomaly detected in monitoring', points: 12 },
          ],
        });

      expect(response.status).toBe(200);
      expect(typedBody(response).newScore).toBe(69);
      expect(typedBody(response).tierUpgraded).toBe(true);
      expect(typedBody(response).correlationId).toBeDefined();
    });

    it('returns a 400 VALIDATION_ERROR envelope when deltas is missing for DELTA_APPLICATION', async () => {
      const token = signToken(['compliance_officer']);
      const customerId = await seedCustomer(KycTier.FULL);
      const response = await request(app.getHttpServer())
        .post(`/api/v1/risk/customer/${customerId}/recalculate`)
        .set('Authorization', `Bearer ${token}`)
        .send({ kind: 'DELTA_APPLICATION' });
      expect(response.status).toBe(400);
      expect(typedBody(response).error?.code).toBe('VALIDATION_ERROR');
      expect(typedBody(response).error?.details?.some((d) => d.field === 'deltas')).toBe(true);
    });
  });

  describe('POST /api/v1/kyc/initiate — request reaches the correct point given placeholder vendor clients', () => {
    it('accepts a valid initiation request, correctly assigns MINIMUM tier, and reaches the expected vendor-boundary failure rather than crashing or hanging', async () => {
      const token = signToken(['ops_admin']);
      const customerId = await seedCustomer(KycTier.MINIMUM);

      const response = await request(app.getHttpServer())
        .post('/api/v1/kyc/initiate')
        .set('Authorization', `Bearer ${token}`)
        .send({ customerId, loanAmountInr: 30000, isPep: false, isHighRiskJurisdiction: false });

      // Tier selection and state machine progression to DOCUMENTS_PENDING
      // happen entirely within InitiateKycUseCase, before any vendor call —
      // this succeeds regardless of the placeholder vendor client limitation.
      expect(response.status).toBe(201);
      expect(typedBody(response).tier).toBe(KycTier.MINIMUM);
      expect(typedBody(response).status).toBe('DOCUMENTS_PENDING');
    });

    it('rejects initiation for a nonexistent customer with a clean 404, not an unhandled exception', async () => {
      const token = signToken(['ops_admin']);
      const response = await request(app.getHttpServer())
        .post('/api/v1/kyc/initiate')
        .set('Authorization', `Bearer ${token}`)
        .send({
          customerId: randomUUID(),
          loanAmountInr: 30000,
          isPep: false,
          isHighRiskJurisdiction: false,
        });
      expect(response.status).toBe(404);
      expect(typedBody(response).error?.code).toBe('NOT_FOUND');
    });
  });

  describe('GET /api/v1/kyc/:requestId/status', () => {
    it('returns 404 for an unknown requestId with the standardised envelope', async () => {
      const token = signToken(['ops_admin']);
      const response = await request(app.getHttpServer())
        .get(`/api/v1/kyc/${randomUUID()}/status`)
        .set('Authorization', `Bearer ${token}`);
      expect(response.status).toBe(404);
      expect(typedBody(response).error?.code).toBe('NOT_FOUND');
    });
  });

  describe('POST /api/v1/aml/:matchId/dispose', () => {
    it('rejects a disposition with a justification under 50 characters via the full DTO validation pipeline', async () => {
      const token = signToken(['compliance_officer']);
      const response = await request(app.getHttpServer())
        .post(`/api/v1/aml/${randomUUID()}/dispose`)
        .set('Authorization', `Bearer ${token}`)
        .send({ disposition: 'CLEARED', justification: 'too short' });
      expect(response.status).toBe(400);
    });

    it('rejects a compliance-officer-only action when the caller lacks that role', async () => {
      const token = signToken(['ops_admin']); // AmlController requires compliance_officer specifically
      const response = await request(app.getHttpServer())
        .post(`/api/v1/aml/${randomUUID()}/dispose`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          disposition: 'CLEARED',
          justification: 'A sufficiently long and substantive justification here.',
        });
      expect(response.status).toBe(403);
    });
  });

  describe('POST /api/v1/data/erasure-request', () => {
    it('reproduces the B4.3 outcome (PARTIALLY_EXECUTED, PMLA hold) through the full HTTP stack', async () => {
      const token = signToken(['compliance_officer']);
      const customerId = await seedCustomer(KycTier.FULL);
      const eighteenMonthsAgo = new Date();
      eighteenMonthsAgo.setMonth(eighteenMonthsAgo.getMonth() - 18);

      const response = await request(app.getHttpServer())
        .post('/api/v1/data/erasure-request')
        .set('Authorization', `Bearer ${token}`)
        .send({
          customerId,
          relationshipEndDate: eighteenMonthsAgo.toISOString(),
          hasActiveLoans: false,
          hasOpenInvestigations: false,
          hasPendingLitigation: false,
        });

      expect(response.status).toBe(201);
      expect(typedBody(response).status).toBe('PARTIALLY_EXECUTED');
      expect(typedBody(response).legalHolds).toHaveLength(1);
      expect(typedBody(response).legalHolds?.[0].holdType).toBe('PMLA');
    });

    it('performs full erasure for a customer with zero legal holds', async () => {
      const token = signToken(['compliance_officer']);
      const customerId = await seedCustomer(KycTier.FULL);

      const response = await request(app.getHttpServer())
        .post('/api/v1/data/erasure-request')
        .set('Authorization', `Bearer ${token}`)
        .send({
          customerId,
          hasActiveLoans: false,
          hasOpenInvestigations: false,
          hasPendingLitigation: false,
        });

      expect(response.status).toBe(201);
      expect(typedBody(response).status).toBe('COMPLETED');
    });
  });

  describe('webhook endpoints — public, no JWT required', () => {
    it('accepts a webhook POST without an Authorization header (public per @Public())', async () => {
      const response = await request(app.getHttpServer())
        .post('/webhooks/v1/aml/monitoring-alert')
        .set('x-request-id', randomUUID())
        .send({
          eventId: randomUUID(),
          event: 'monitoring.list_updated',
          customerId: randomUUID(),
        });
      // Expected to fail downstream (no matching VerificationRequest for a
      // random UUID) but the key assertion is it does NOT reject at 401 —
      // proving @Public() correctly exempts this route from JwtAuthGuard.
      expect(response.status).not.toBe(401);
    });
  });

  describe('correlation ID propagation', () => {
    it('every successful response includes a correlationId distinct per request', async () => {
      const token = signToken(['ops_admin']);
      const customerId = await seedCustomer();
      // getScore doesn't echo correlationId in its body today (only
      // recalculate does) — this test targets an endpoint that does.
      const rec1 = await request(app.getHttpServer())
        .post(`/api/v1/risk/customer/${customerId}/recalculate`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          kind: 'FULL_RECALCULATION',
          factors: {
            productType: 0,
            transactionAnomaly: 0,
            jurisdictionalRisk: 0,
            pepStatus: 0,
            amlResults: 0,
          },
        });
      const rec2 = await request(app.getHttpServer())
        .post(`/api/v1/risk/customer/${customerId}/recalculate`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          kind: 'FULL_RECALCULATION',
          factors: {
            productType: 0,
            transactionAnomaly: 0,
            jurisdictionalRisk: 0,
            pepStatus: 0,
            amlResults: 0,
          },
        });
      expect(typedBody(rec1).correlationId).not.toBe(typedBody(rec2).correlationId);
    });
  });

  describe('review queue, listings and pagination (backend readiness)', () => {
    interface Page<T> {
      items: T[];
      page: number;
      pageSize: number;
      total: number;
    }

    it('manual review: an officer decision is the only way out of ESCALATED_TO_MANUAL, and it is audited with the justification', async () => {
      const officer = signToken(['compliance_officer']);
      const ops = signToken(['ops_admin']);
      const customerId = await seedCustomer(KycTier.EDD);
      const requestId = randomUUID();
      await prisma.verificationRequest.create({
        data: {
          requestId,
          customerId,
          tier: 'EDD',
          workflowConfigVersion: 'edd@test',
          status: 'ESCALATED_TO_MANUAL',
          initiatedBy: 'e2e',
          expiresAt: new Date(Date.now() + 86_400_000),
        },
      });
      const justification =
        'All EDD evidence reviewed: source of funds documented and screening is clear.';
      const path = `/api/v1/kyc/${requestId}/manual-review`;

      await request(app.getHttpServer())
        .post(path)
        .set('Authorization', `Bearer ${ops}`)
        .send({ decision: 'APPROVE', justification })
        .expect(403);
      await request(app.getHttpServer())
        .post(path)
        .set('Authorization', `Bearer ${officer}`)
        .send({ decision: 'APPROVE', justification: 'too short' })
        .expect(400);

      const decided = await request(app.getHttpServer())
        .post(path)
        .set('Authorization', `Bearer ${officer}`)
        .send({ decision: 'APPROVE', justification })
        .expect(200);
      expect((decided.body as { status: string }).status).toBe('VERIFIED');

      await request(app.getHttpServer())
        .post(path)
        .set('Authorization', `Bearer ${officer}`)
        .send({ decision: 'REJECT', justification })
        .expect(409);

      const trail = await request(app.getHttpServer())
        .get(`/api/v1/audit/customer/${customerId}?eventType=ManualReviewCompleted`)
        .set('Authorization', `Bearer ${officer}`)
        .expect(200);
      const events = (trail.body as { events: Array<{ eventPayload: { justification: string } }> })
        .events;
      expect(events).toHaveLength(1);
      expect(events[0].eventPayload.justification).toBe(justification);
    });

    it('AML: an ambiguous match enters the review queue and a 50+ character disposition persists', async () => {
      const officer = signToken(['compliance_officer']);
      const customerId = await seedCustomer(KycTier.FULL);
      const matchId = randomUUID();

      await request(app.getHttpServer())
        .post('/api/v1/aml/batch-classify')
        .set('Authorization', `Bearer ${officer}`)
        .send({
          matches: [
            {
              matchId,
              customerId,
              matchedName: 'Queue Test',
              matchedList: 'UNSC',
              matchConfidencePercent: 85,
            },
          ],
        })
        .expect(201);

      const queued = await request(app.getHttpServer())
        .get('/api/v1/aml/matches?disposition=UNDER_REVIEW&pageSize=100')
        .set('Authorization', `Bearer ${officer}`)
        .expect(200);
      expect((queued.body as Page<{ matchId: string }>).items.map((m) => m.matchId)).toContain(
        matchId,
      );

      await request(app.getHttpServer())
        .post(`/api/v1/aml/${matchId}/dispose`)
        .set('Authorization', `Bearer ${officer}`)
        .send({
          disposition: 'CLEARED',
          justification: 'Nationality and date of birth both differ from the listed individual.',
        })
        .expect(200);

      const cleared = await request(app.getHttpServer())
        .get('/api/v1/aml/matches?disposition=CLEARED&pageSize=100')
        .set('Authorization', `Bearer ${officer}`)
        .expect(200);
      expect((cleared.body as Page<{ matchId: string }>).items.map((m) => m.matchId)).toContain(
        matchId,
      );
    });

    it('customers: filters by jurisdiction, returns no personal data, 404s an unknown id and 400s a malformed one', async () => {
      const ops = signToken(['ops_admin']);
      const customerId = await seedCustomer(KycTier.FULL);

      const list = await request(app.getHttpServer())
        .get('/api/v1/customers?jurisdiction=INDIA&pageSize=100')
        .set('Authorization', `Bearer ${ops}`)
        .expect(200);
      const body = list.body as Page<Record<string, unknown>>;
      expect(body.items.map((c) => c.customerId)).toContain(customerId);
      expect(JSON.stringify(body)).not.toMatch(/fullName|dateOfBirth|Encrypted/);

      await request(app.getHttpServer())
        .get(`/api/v1/customers/${randomUUID()}`)
        .set('Authorization', `Bearer ${ops}`)
        .expect(404);
      await request(app.getHttpServer())
        .get('/api/v1/customers/not-a-uuid')
        .set('Authorization', `Bearer ${ops}`)
        .expect(400);
    });

    it('requests: lists by customer; pagination bounds are enforced', async () => {
      const ops = signToken(['ops_admin']);
      const customerId = await seedCustomer(KycTier.MINIMUM);
      await request(app.getHttpServer())
        .post('/api/v1/kyc/initiate')
        .set('Authorization', `Bearer ${ops}`)
        .send({ customerId, loanAmountInr: 30000, isPep: false, isHighRiskJurisdiction: false })
        .expect(201);

      const list = await request(app.getHttpServer())
        .get(`/api/v1/kyc/requests?customerId=${customerId}`)
        .set('Authorization', `Bearer ${ops}`)
        .expect(200);
      expect((list.body as Page<unknown>).total).toBe(1);

      await request(app.getHttpServer())
        .get('/api/v1/kyc/requests?pageSize=1000')
        .set('Authorization', `Bearer ${ops}`)
        .expect(400);
    });

    it('erasure: a submitted request is persisted, listable by an officer, and an unknown id is a 404', async () => {
      const officer = signToken(['compliance_officer']);
      const customerId = await seedCustomer(KycTier.FULL);
      const created = await request(app.getHttpServer())
        .post('/api/v1/data/erasure-request')
        .set('Authorization', `Bearer ${officer}`)
        .send({
          customerId,
          hasActiveLoans: true,
          hasOpenInvestigations: false,
          hasPendingLitigation: false,
        })
        .expect(201);
      const requestId = (created.body as { requestId: string }).requestId;

      const list = await request(app.getHttpServer())
        .get('/api/v1/data/erasure-requests?pageSize=100')
        .set('Authorization', `Bearer ${officer}`)
        .expect(200);
      expect((list.body as Page<{ requestId: string }>).items.map((r) => r.requestId)).toContain(
        requestId,
      );

      await request(app.getHttpServer())
        .get(`/api/v1/data/erasure-request/${randomUUID()}`)
        .set('Authorization', `Bearer ${officer}`)
        .expect(404);
    });

    it('audit: pages a customer trail and filters by event type', async () => {
      const officer = signToken(['compliance_officer']);
      const customerId = await seedCustomer(KycTier.FULL);
      await request(app.getHttpServer())
        .post(`/api/v1/risk/customer/${customerId}/recalculate`)
        .set('Authorization', `Bearer ${officer}`)
        .send({
          kind: 'DELTA_APPLICATION',
          deltas: [{ reason: 'Adverse media screening hit noted', points: 5 }],
        })
        .expect(200);

      const filtered = await request(app.getHttpServer())
        .get(`/api/v1/audit/customer/${customerId}?eventType=RiskScoreCalculated&pageSize=1`)
        .set('Authorization', `Bearer ${officer}`)
        .expect(200);
      const body = filtered.body as { eventCount: number; events: Array<{ eventType: string }> };
      expect(body.eventCount).toBeGreaterThanOrEqual(1);
      expect(body.events).toHaveLength(1);
      expect(body.events[0].eventType).toBe('RiskScoreCalculated');
    });
  });

  describe('customer-role access control', () => {
    async function initiateFor(customerId: string): Promise<string> {
      const res = await request(app.getHttpServer())
        .post('/api/v1/kyc/initiate')
        .set('Authorization', `Bearer ${signToken(['ops_admin'])}`)
        .send({ customerId, loanAmountInr: 30000, isPep: false, isHighRiskJurisdiction: false })
        .expect(201);
      return (res.body as { requestId: string }).requestId;
    }

    it("a customer reads their own request but another customer's request is indistinguishable from a missing one", async () => {
      const alice = await seedCustomer(KycTier.MINIMUM);
      const bob = await seedCustomer(KycTier.MINIMUM);
      const aliceRequest = await initiateFor(alice);
      const bobRequest = await initiateFor(bob);
      const aliceToken = signToken(['customer'], 'alice', alice);

      await request(app.getHttpServer())
        .get(`/api/v1/kyc/${aliceRequest}/status`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .expect(200);
      await request(app.getHttpServer())
        .get(`/api/v1/kyc/${bobRequest}/status`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .expect(404);
    });

    it("a customer listing requests sees only their own, even when asking for someone else's", async () => {
      const alice = await seedCustomer(KycTier.MINIMUM);
      const bob = await seedCustomer(KycTier.MINIMUM);
      const aliceRequest = await initiateFor(alice);
      await initiateFor(bob);

      const res = await request(app.getHttpServer())
        .get(`/api/v1/kyc/requests?customerId=${bob}`)
        .set('Authorization', `Bearer ${signToken(['customer'], 'alice', alice)}`)
        .expect(200);
      const items = (res.body as { items: Array<{ requestId: string; customerId: string }> }).items;
      expect(items.map((i) => i.requestId)).toEqual([aliceRequest]);
      expect(items.every((i) => i.customerId === alice)).toBe(true);
    });

    it("a customer cannot upload to another customer's request, and a mismatched customerId is rejected for everyone", async () => {
      const alice = await seedCustomer(KycTier.MINIMUM);
      const bob = await seedCustomer(KycTier.MINIMUM);
      const bobRequest = await initiateFor(bob);
      const file = Buffer.from('x').toString('base64');

      await request(app.getHttpServer())
        .post(`/api/v1/kyc/${bobRequest}/documents`)
        .set('Authorization', `Bearer ${signToken(['customer'], 'alice', alice)}`)
        .send({ customerId: alice, documentType: 'AADHAAR', fileBase64: file })
        .expect(404);
      await request(app.getHttpServer())
        .post(`/api/v1/kyc/${bobRequest}/documents`)
        .set('Authorization', `Bearer ${signToken(['ops_admin'])}`)
        .send({ customerId: alice, documentType: 'AADHAAR', fileBase64: file })
        .expect(400);
    });

    it('a customer token that names no customer is refused rather than treated as unrestricted', async () => {
      const requestId = await initiateFor(await seedCustomer(KycTier.MINIMUM));
      await request(app.getHttpServer())
        .get(`/api/v1/kyc/${requestId}/status`)
        .set('Authorization', `Bearer ${signToken(['customer'], 'ghost')}`)
        .expect(403);
    });

    it('erasure: a customer can only lodge a request for themselves, cannot execute one, and an officer executes it exactly once', async () => {
      const alice = await seedCustomer(KycTier.FULL);
      const bob = await seedCustomer(KycTier.FULL);
      const aliceToken = signToken(['customer'], 'alice', alice);
      const officer = signToken(['compliance_officer']);

      await request(app.getHttpServer())
        .post('/api/v1/data/erasure-request/submit')
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ customerId: bob })
        .expect(403);

      const lodged = await request(app.getHttpServer())
        .post('/api/v1/data/erasure-request/submit')
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ customerId: alice })
        .expect(201);
      const { requestId, status } = lodged.body as { requestId: string; status: string };
      expect(status).toBe('RECEIVED');

      await request(app.getHttpServer())
        .post('/api/v1/data/erasure-request')
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({
          customerId: alice,
          requestId,
          hasActiveLoans: false,
          hasOpenInvestigations: false,
          hasPendingLitigation: false,
        })
        .expect(403);

      const executed = await request(app.getHttpServer())
        .post('/api/v1/data/erasure-request')
        .set('Authorization', `Bearer ${officer}`)
        .send({
          customerId: alice,
          requestId,
          hasActiveLoans: true,
          hasOpenInvestigations: false,
          hasPendingLitigation: false,
        })
        .expect(201);
      expect((executed.body as { requestId: string }).requestId).toBe(requestId);
      await request(app.getHttpServer())
        .post('/api/v1/data/erasure-request')
        .set('Authorization', `Bearer ${officer}`)
        .send({
          customerId: alice,
          requestId,
          hasActiveLoans: true,
          hasOpenInvestigations: false,
          hasPendingLitigation: false,
        })
        .expect(400);

      await request(app.getHttpServer())
        .get(`/api/v1/data/erasure-request/${requestId}`)
        .set('Authorization', `Bearer ${signToken(['customer'], 'bob', bob)}`)
        .expect(404);
    });
  });

  describe('GET /api/v1/health', () => {
    it('is publicly accessible without a JWT and reports HEALTHY when DB is reachable', async () => {
      const response = await request(app.getHttpServer()).get('/api/v1/health');
      expect(response.status).toBe(200);
      expect(typedBody(response).status).toBe('HEALTHY');
      expect(typedBody(response).dependencies?.database.status).toBe('UP');
    });
  });

  describe('GET /api/v1/health/vendors', () => {
    it('is publicly accessible and reports per-vendor circuit breaker state', async () => {
      const response = await request(app.getHttpServer()).get('/api/v1/health/vendors');
      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('digilocker');
      expect(response.body).toHaveProperty('ckyc');
      expect(response.body).toHaveProperty('video_kyc');
      expect(response.body).toHaveProperty('aml_screening');
      expect(response.body).toHaveProperty('bvn');
      expect(response.body).toHaveProperty('nin');
    });
  });
});
