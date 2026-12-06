import './simulated-env';
import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';
import { JwtService } from '@nestjs/jwt';
import * as request from 'supertest';
import { randomUUID } from 'crypto';
import { HTTP_BODY_LIMIT_BYTES } from '../../src/api/limits';
import { AppModule } from '../../src/app.module';
import { DomainExceptionFilter } from '../../src/api/domain-exception.filter';
import { registerCorrelationIdHook } from '../../src/api/register-correlation-id-hook';
import { PrismaService } from '../../src/infrastructure/persistence/prisma.service';
import { EncryptionService } from '../../src/infrastructure/encryption/encryption.service';
import { sealIdentity } from '../../src/infrastructure/encryption/customer-identity.codec';
import { AuditActorType } from '../../src/domain/entities/audit-event.entity';
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';

/**
 * The journeys that were impossible before backend readiness: a customer
 * actually reaching VERIFIED, a sanctions hit being stopped, and a vendor
 * outage being waited out instead of rejected. Runs against real Postgres
 * with VENDOR_MODE=simulated (deterministic in-process vendors).
 */
describe('verification journeys (simulated vendors)', () => {
  let app: NestFastifyApplication;
  let prisma: PrismaService;
  let encryption: EncryptionService;
  let jwt: JwtService;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter({ bodyLimit: HTTP_BODY_LIMIT_BYTES }),
    );
    registerCorrelationIdHook(app);
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        exceptionFactory: (errors) =>
          new BadRequestException({
            error: {
              code: 'VALIDATION_ERROR',
              message: 'Request validation failed',
              details: errors.map((e) => ({ field: e.property })),
            },
          }),
      }),
    );
    app.useGlobalFilters(new DomainExceptionFilter());
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
    prisma = moduleRef.get(PrismaService);
    encryption = moduleRef.get(EncryptionService);
    jwt = moduleRef.get(JwtService);
  });

  afterAll(async () => {
    for (const t of ['no_update', 'no_delete']) {
      await prisma.$executeRawUnsafe(
        `ALTER TABLE audit_events DISABLE TRIGGER trg_audit_events_${t}`,
      );
    }
    await prisma.$executeRawUnsafe('TRUNCATE audit_events');
    await prisma.amlMatchDetail.deleteMany({});
    await prisma.amlScreeningResult.deleteMany({});
    await prisma.verificationStep.deleteMany({});
    await prisma.document.deleteMany({});
    await prisma.verificationRequest.deleteMany({});
    await prisma.customer.deleteMany({});
    for (const t of ['no_update', 'no_delete']) {
      await prisma.$executeRawUnsafe(
        `ALTER TABLE audit_events ENABLE TRIGGER trg_audit_events_${t}`,
      );
    }
    await app.close();
  });

  const token = (roles: string[]) =>
    jwt.sign({ sub: 'e2e', actorType: AuditActorType.USER, roles });
  const auth = (roles: string[]) => ({ Authorization: `Bearer ${token(roles)}` });

  async function seed(opts: {
    jurisdiction: 'INDIA' | 'NIGERIA';
    tier: 'MINIMUM' | 'CBN_TIER_1';
    fullName?: string;
    attributes?: Record<string, string>;
  }): Promise<string> {
    const customerId = randomUUID();
    const sealed = await sealIdentity(encryption, {
      fullName: opts.fullName ?? 'Journey Customer',
      dateOfBirth: '1990-01-01',
      ...opts.attributes,
    });
    await prisma.customer.create({
      data: {
        customerId,
        externalId: `journey-${customerId}`,
        ...sealed,
        kycTier: opts.tier,
        jurisdiction: opts.jurisdiction,
        kycStatus: 'NOT_STARTED',
        riskScore: 10,
        riskFactors: {},
      },
    });
    return customerId;
  }

  const initiate = (customerId: string, body: object = {}) =>
    request(app.getHttpServer())
      .post('/api/v1/kyc/initiate')
      .set(auth(['ops_admin']))
      .send({ customerId, ...body });

  const statusOf = async (requestId: string) =>
    (
      await request(app.getHttpServer())
        .get(`/api/v1/kyc/${requestId}/status`)
        .set(auth(['ops_admin']))
        .expect(200)
    ).body as {
      status: string;
      phase: string;
      customerMessage: string;
      tier: string;
      requiredDocuments: Array<{ documentType: string; mandatory: boolean }>;
      receivedDocuments: string[];
    };

  it('India MINIMUM: initiate, upload the Aadhaar, and the customer is VERIFIED', async () => {
    const customerId = await seed({ jurisdiction: 'INDIA', tier: 'MINIMUM' });
    const started = await initiate(customerId, { loanAmountInr: 30000 }).expect(201);
    const { requestId } = started.body as { requestId: string };
    expect((started.body as { status: string }).status).toBe('DOCUMENTS_PENDING');
    const before = await statusOf(requestId);
    expect(before.requiredDocuments).toEqual([{ documentType: 'AADHAAR', mandatory: true }]);
    expect(before.receivedDocuments).toEqual([]);

    const uploaded = await request(app.getHttpServer())
      .post(`/api/v1/kyc/${requestId}/documents`)
      .set(auth(['ops_admin']))
      .send({
        customerId,
        documentType: 'AADHAAR',
        fileBase64: Buffer.from('aadhaar').toString('base64'),
      })
      .expect(201);
    expect((uploaded.body as { requestStatus: string }).requestStatus).toBe('VERIFIED');
    const after = await statusOf(requestId);
    expect(after.phase).toBe('VERIFIED');
    expect(after.receivedDocuments).toEqual(['AADHAAR']);
  });

  it('Nigeria: BVN + NIN on file gives CBN Tier 2, and with no documents to wait for the customer is verified at once', async () => {
    const customerId = await seed({
      jurisdiction: 'NIGERIA',
      tier: 'CBN_TIER_1',
      attributes: { bvn: '22222222221', nin: '33333333331' },
    });
    const res = await initiate(customerId).expect(201);
    expect(res.body).toMatchObject({ tier: 'CBN_TIER_2', status: 'VERIFIED' });
  });

  it('a sanctions hit is stopped for a human, appears in the AML queue, and verification completes only on the officer decision', async () => {
    const customerId = await seed({
      jurisdiction: 'NIGERIA',
      tier: 'CBN_TIER_1',
      fullName: 'Sanctioned Test Person',
      attributes: { bvn: '44444444441', nin: '55555555551' },
    });
    const res = await initiate(customerId).expect(201);
    const { requestId } = res.body as { requestId: string; status: string };
    expect((res.body as { status: string }).status).toBe('ESCALATED_TO_MANUAL');
    expect((await statusOf(requestId)).phase).toBe('UNDER_REVIEW');

    const queue = await request(app.getHttpServer())
      .get('/api/v1/aml/matches?disposition=PENDING&pageSize=100')
      .set(auth(['compliance_officer']))
      .expect(200);
    const items = (queue.body as { items: Array<{ customerId: string }> }).items;
    expect(items.some((m) => m.customerId === customerId)).toBe(true);

    await request(app.getHttpServer())
      .post(`/api/v1/kyc/${requestId}/manual-review`)
      .set(auth(['compliance_officer']))
      .send({
        decision: 'REJECT',
        justification: 'Name and list entry are an exact match; account must not be opened.',
      })
      .expect(200);
    expect((await statusOf(requestId)).status).toBe('REJECTED');
  });

  it('a vendor outage leaves the request waiting rather than rejected, and a retry after recovery verifies it', async () => {
    const customerId = await seed({
      jurisdiction: 'NIGERIA',
      tier: 'CBN_TIER_1',
      attributes: { bvn: '66666666661', nin: '77777777771' },
    });
    const toggle = (down: boolean) =>
      request(app.getHttpServer())
        .post('/api/v1/simulation/outage')
        .set(auth(['ops_admin']))
        .send({ vendor: 'bvn', down })
        .expect(200);

    await toggle(true);
    const started = await initiate(customerId).expect(201);
    const { requestId } = started.body as { requestId: string; status: string };
    const waiting = await statusOf(requestId);
    expect(waiting.status).toBe('VERIFICATION_IN_PROGRESS');
    expect(waiting.phase).toBe('WAITING_ON_VENDOR');
    expect(waiting.customerMessage).toMatch(/not been rejected/);

    await toggle(false);
    const retried = await request(app.getHttpServer())
      .post(`/api/v1/kyc/${requestId}/retry`)
      .set(auth(['ops_admin']))
      .expect(200);
    expect(retried.body).toMatchObject({ status: 'VERIFIED', retryPending: false });

    // A verified request must never be silently re-run.
    await request(app.getHttpServer())
      .post(`/api/v1/kyc/${requestId}/retry`)
      .set(auth(['ops_admin']))
      .expect(409);
  }, 60_000);

  it('returns the caller-supplied request id, a clean 403 envelope, and rejects an oversized file', async () => {
    const id = randomUUID();
    const forbidden = await request(app.getHttpServer())
      .get('/api/v1/aml/matches')
      .set(auth(['customer']))
      .set('x-request-id', id)
      .expect(403);
    expect(forbidden.headers['x-request-id']).toBe(id);
    expect(forbidden.body).toMatchObject({
      error: { code: 'AUTHORISATION_ERROR', correlationId: id },
    });

    const tooBig = await request(app.getHttpServer())
      .post(`/api/v1/kyc/${randomUUID()}/documents`)
      .set(auth(['ops_admin']))
      .send({
        customerId: randomUUID(),
        documentType: 'AADHAAR',
        fileBase64: 'A'.repeat(7_000_000),
      })
      .expect(400);
    expect(tooBig.body).toMatchObject({ error: { code: 'VALIDATION_ERROR' } });
  });
});
