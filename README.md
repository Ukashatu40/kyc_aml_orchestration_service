# BED-6D — KYC/AML Orchestration Service

[![CI](https://github.com/Ukashatu40/BED-6D-Ukashatu-KYCOrchestration/actions/workflows/ci.yml/badge.svg)](https://github.com/Ukashatu40/BED-6D-Ukashatu-KYCOrchestration/actions/workflows/ci.yml)

**Assessment:** BED-6D (Back End Developer track, Assessment 4 of 4)  
**Candidate:** Ukashatu  
**Repository:** BED-6D-Ukashatu-KYCOrchestration

A production-grade KYC/AML orchestration service that abstracts six identity
verification vendors (Digilocker, CKYC, SigniVision, GlobalWatch for India;
NIBSS BVN and NIMC NIN for Nigeria) behind a unified API, implements both
RBI-aligned (Minimum/Full/EDD) and CBN-aligned (Tier 1/2/3) tiered KYC,
encrypts all stored documents, and produces a tamper-evident, hash-chained
audit trail suitable for regulatory inspection.

> **Provenance:** originally built as the Zetheta BED-6D assessment
> submission (India-only: RBI, PMLA, DPDP, CKYC, Digilocker). It has since
> been extended as a personal portfolio project: the original review gaps
> were closed (PII log redaction, Redis-backed webhook idempotency, the
> Strategy Pattern wired into the real runtime, rendered architecture
> diagrams, a clean `npm run lint`) and Nigeria was added as a second
> jurisdiction to test the architecture's central claim — see
> [ADR-008](docs/adr/ADR-008-multi-jurisdiction-extensibility.md).

---

## Architecture Summary

Hexagonal (Ports and Adapters) architecture across seven layers:

```text
API Gateway → Orchestration Engine → Vendor Abstraction Layer
                     ↓
      Workflow Engine ← → State Machine
                     ↓
 Document Storage ← → Encryption Service
                     ↓
            Audit Trail Service
                     ↓
           Risk Scoring Engine
```

- **Domain layer** (`src/domain/`): Zero infrastructure dependencies. Entities, value objects, the verification state machine (18 guarded transitions), risk scoring engine, legal hold evaluation.
- **Application layer** (`src/application/`): Use cases, ports (interfaces), and the workflow engine.
- **Infrastructure layer** (`src/infrastructure/`): Prisma repositories, the six vendor adapters with per-vendor circuit breakers, envelope encryption with local KMS simulation, and document storage.
- **API layer** (`src/api/`): NestJS controllers, DTOs, JWT/RBAC guards, and the centralized domain exception filter.

See `/docs/adr/` for the reasoning behind each major architectural decision, and `/docs/architecture/` for diagrams.

---

## Multi-Jurisdiction Support (India + Nigeria)

Jurisdiction is a first-class value on `Customer` (default `INDIA`); it scopes the tier ladder, the record-retention legal hold, and the reporting authority.

| Concern | India | Nigeria |
|---|---|---|
| Tiers | Minimum / Full / EDD (`TierSelector`, loan-amount driven) | CBN Tier 1 / 2 / 3 (`CbnTierSelector`, driven by completed BVN / NIN / address checks; PEPs always Tier 3) |
| Identity vendors | Digilocker, CKYC | NIBSS BVN (`BvnAdapter`), NIMC NIN (`NinAdapter`) |
| Workflows | `config/workflows/{minimum-kyc,full-kyc,edd}.yml` | `config/workflows/cbn-tier-{1,2,3}.yml` |
| Erasure right | DPDP Act 2023 §8(7) | NDPA 2023 §37 |
| Retention hold that overrides erasure | PMLA §12 — 5 years post-relationship (`PMLA`) | Money Laundering (Prevention and Prohibition) Act 2022 — 5 years (`NIGERIA_AML_ACT`) |
| STR reporting authority | FIU-IND | NFIU |

CBN tier transaction limits are CBN-revisable and are documented in the workflow YAMLs as illustrative; they are not enforced by this service. Adding Nigeria required no changes to `WorkflowEngine`, `VerificationStateMachine`, the circuit breaker, or the audit trail — see ADR-008 for the evidence and the honest list of what Nigeria support does *not* include.

---

## Prerequisites

- Node.js 20+
- Docker and Docker Compose
- npm

---

## Setup

```bash
npm install
docker-compose up -d
cp .env.example .env    # edit as needed — defaults work for local dev
npx prisma migrate dev
npm run start:dev
```

The API is available at `http://localhost:3000`, with interactive Swagger documentation at `http://localhost:3000/docs`.

### Try it

The service has no login endpoint (authentication belongs to the lending platform in front of it), so mint a token and seed two demo customers (one India, one Nigeria) first:

```bash
npm run demo -- seed
npm run demo -- token compliance_officer   # or ops_admin | system | customer
```

Seeded customers are sealed with the real encryption service. To run a customer all the way to `VERIFIED` without real vendor credentials, start the service with `VENDOR_MODE=simulated`: all six vendors become deterministic in-process stand-ins, and `GET /api/v1/health` reports `vendorMode: "simulated"`. The `demo-nigeria-sanctioned` customer triggers a simulated sanctions match (the name contains "Sanctioned"), which routes to the AML review queue. For BVN/NIN a number ending `000` is "not found" and ending `999` is "no match". As `ops_admin`, `POST /api/v1/simulation/outage` switches a simulated vendor down and back up to demonstrate that an outage leaves a request waiting (`WAITING_ON_VENDOR`) instead of rejecting it; those routes exist only in simulated mode. Simulated mode refuses to start under `NODE_ENV=production` unless `ALLOW_SIMULATED_VENDORS=true`.

Use the token as a Bearer token in Swagger UI, or import `docs/postman/kyc-aml-orchestration.postman_collection.json` and `docs/postman/local.postman_environment.json` into Postman and set `bearerToken`.

---

## Environment Variables

See `.env.example` for the full list.

Required variables:

- `DATABASE_URL`
- `REDIS_HOST`
- `REDIS_PORT`
- `JWT_SECRET`
- `KMS_MASTER_KEY_PATH`

Optional: `VENDOR_MODE` (`simulated` for in-process stand-in vendors), `ALLOW_SIMULATED_VENDORS`, `AUTO_RETRY_INTERVAL_SECONDS` (when set, a background job retries requests left waiting on a vendor outage; off by default).

The application fails fast at startup with a clear error if any required variable is missing (`src/config/env.validation.ts`).

---

## API Quickstart

All endpoints except `/webhooks/v1/*` require a Bearer JWT.

For local testing, sign a token with the roles you need:

```bash
node -e "
const jwt = require('@nestjs/jwt');
// or use any JWT library with your JWT_SECRET to sign:
// { sub: 'test-user', actorType: 'USER', roles: ['ops_admin'] }
"
```

Example request:

```bash
curl -X POST http://localhost:3000/api/v1/kyc/initiate \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{"customerId": "<uuid>", "loanAmountInr": 30000, "isPep": false, "isHighRiskJurisdiction": false}'
```

Full endpoint reference:

- `/docs/api/openapi.yaml`
- Live Swagger UI: `/docs`

---

## Testing

Three separate test suites are run independently since integration and end-to-end tests share a single PostgreSQL instance and must not execute in parallel.

```bash
npm run test:unit         # fast, no external dependencies — 507 tests
npm run test:integration  # requires Postgres and Redis running — 41 tests, serial
npm run test:contract     # mocks only, no external dependencies — 39 tests
npm run test:e2e          # full HTTP stack, requires Postgres and Redis — 19 tests, serial
npm run test:coverage     # coverage report for src/domain/ and src/application/
```

Current status:

- All suites green (606 tests total across unit/integration/contract/e2e).
- Coverage on `src/domain/` and `src/application/`: 96%+ statements, 89%+ branches, 93%+ functions (see the coverage report for exact numbers).
- The two previously under-tested entities (`verification-request`, `document`) and the three India `VerificationStrategy` classes are now covered; the strategies are the live runtime path, not dead code.

### Test Structure

- `src/**/*.spec.ts` — Unit tests, colocated with source, using in-memory fakes for every port.
- `test/contract/` — Contract tests verifying all six vendor adapters conform identically to `KycVendorPort`.
- `test/integration/` — Tests against a real PostgreSQL instance, including the five Part C.4 scenario reproductions.
- `test/e2e/` — Full-stack HTTP tests via `supertest` against a bootstrapped Nest application.

---

## Known Limitations

| Area | Status | Notes |
|---|---|---|
| Real vendor sandbox clients | Not built | `VendorAdapterFactory` wires placeholder HTTP/SOAP clients (all six vendors, including BVN and NIN) that throw on invocation. Every adapter's *logic* (retry, circuit breaking, error mapping) is fully built and unit/contract tested against mocks. |
| Multipart document upload | Base64-in-JSON placeholder | True multipart streaming not implemented. |
| Real async webhook queueing | Synchronous inline processing | BullMQ is a dependency but webhook endpoints call the use case directly rather than enqueueing to a background worker. |
| `VendorReferenceIndex` | Not built | Vendor session ID → internal requestId mapping expected via header/query param from the caller. |
| CKYC certificate expiry alerting | Reactive only | `CkycAdapter` correctly rejects expired-cert calls; proactive 60/30/7-day alerting not scheduled. |
| CKYC webhook endpoint | Explicitly non-functional | CKYC/CERSAI has no real webhook model — `/webhooks/v1/ckyc/upload-status` now honestly reports `processed: false` with a reason rather than silently accepting unactionable traffic. |
| STR (Suspicious Transaction Report) XML generation | Not built | Scenario B4.2's batch cascade (auto-classification, auto-freeze, STR task creation, ambiguous review queue) is fully implemented and tested. Actual XML generation in either regulator's format (FIU-IND or NFIU) is out of scope — the spec references "FIU-IND's prescribed XML format" but does not provide that schema anywhere in the document. STR tasks do record which authority (`FIU-IND` / `NFIU`) they belong to. |
| Simulated vendors | Demo only | `VENDOR_MODE=simulated` is a scripted stand-in, not an integration. Without it, vendor calls fail (placeholder clients). `/health` states which mode is active. |
| Retrying a waiting request | Re-runs every step | A retry after a vendor outage re-executes the whole workflow, including steps that already passed, and each attempt adds step records. |
| Customer erasure requests | Lodge only | A `customer` token can lodge an erasure request; a `compliance_officer` evaluates it against legal holds and executes it. Only name and date of birth are anonymised; documents and audit events are retained. |
| Audit hash coverage | Partial | The hash chain covers event id, type, payload and timestamps, not `actorId`, `customerId` or `correlationId`. Chain verification therefore reports "no break detected in the covered fields", not tamper-proofing. |
| BVN/NIN error taxonomy and CBN limits | Illustrative | NIBSS/NIMC publish no per-code error tables, so the BVN/NIN error maps are representative codes plus a default fallback; CBN tier limits are revisable and not enforced. |

---

## Documentation Index

- `/docs/adr/` — Architecture Decision Records
- `/docs/architecture/` — System diagram, ER diagram, state machine diagram, sequence diagrams
- `/docs/api/openapi.yaml` — Full API specification
- `/docs/postman/` — Postman collection and environment, generated from the OpenAPI spec (`npm run docs:postman`)
- `/docs/deployment.md` — Container, CI and hosted-demo notes, including what is and isn't verified
- `/docs/runbook.md` — Operational procedures
- `/docs/ai-usage.md` — AI-assisted development disclosure per Section E5