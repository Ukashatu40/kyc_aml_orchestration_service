# BED-6D — KYC/AML Orchestration Service

**Assessment:** BED-6D (Back End Developer track, Assessment 4 of 4)  
**Candidate:** Ukashatu  
**Repository:** BED-6D-Ukashatu-KYCOrchestration

A production-grade KYC/AML orchestration service that abstracts four identity
verification vendors (Digilocker, CKYC, SigniVision, GlobalWatch) behind a
unified API, implements RBI-aligned tiered KYC (Minimum/Full/EDD), encrypts
all stored documents, and produces a tamper-evident, hash-chained audit
trail suitable for regulatory inspection.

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
- **Infrastructure layer** (`src/infrastructure/`): Prisma repositories, the four vendor adapters with per-vendor circuit breakers, envelope encryption with local KMS simulation, and document storage.
- **API layer** (`src/api/`): NestJS controllers, DTOs, JWT/RBAC guards, and the centralized domain exception filter.

See `/docs/adr/` for the reasoning behind each major architectural decision, and `/docs/architecture/` for diagrams.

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

---

## Environment Variables

See `.env.example` for the full list.

Required variables:

- `DATABASE_URL`
- `REDIS_HOST`
- `REDIS_PORT`
- `JWT_SECRET`
- `KMS_MASTER_KEY_PATH`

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
npm run test:unit         # fast, no external dependencies — 367 tests
npm run test:integration  # requires Postgres running — 37 tests, serial
npm run test:e2e          # full HTTP stack, requires Postgres — 17 tests, serial
npm run test:coverage     # coverage report for src/domain/ and src/application/
```

Current status:

- All suites green.
- Coverage on `src/domain/` and `src/application/`: 90%+ statements and 84%+ branches (see the coverage report for the exact numbers at the time of submission).

### Test Structure

- `src/**/*.spec.ts` — Unit tests, colocated with source, using in-memory fakes for every port.
- `test/contract/` — Contract tests verifying all four vendor adapters conform identically to `KycVendorPort`.
- `test/integration/` — Tests against a real PostgreSQL instance, including the five Part C.4 scenario reproductions.
- `test/e2e/` — Full-stack HTTP tests via `supertest` against a bootstrapped Nest application.

---

## Known Limitations

| Area | Status | Notes |
|---|---|---|
| Real vendor sandbox clients | Not built | `VendorAdapterFactory` wires placeholder HTTP/SOAP clients that throw on invocation. Every adapter's *logic* (retry, circuit breaking, error mapping) is fully built and unit/contract tested against mocks. |
| Multipart document upload | Base64-in-JSON placeholder | True multipart streaming not implemented. |
| Real async webhook queueing | Synchronous inline processing | BullMQ is a dependency but webhook endpoints call the use case directly rather than enqueueing to a background worker. |
| `VendorReferenceIndex` | Not built | Vendor session ID → internal requestId mapping expected via header/query param from the caller. |
| CKYC certificate expiry alerting | Reactive only | `CkycAdapter` correctly rejects expired-cert calls; proactive 60/30/7-day alerting not scheduled. |
| CKYC webhook endpoint | Explicitly non-functional | CKYC/CERSAI has no real webhook model — `/webhooks/v1/ckyc/upload-status` now honestly reports `processed: false` with a reason rather than silently accepting unactionable traffic. |
| STR (Suspicious Transaction Report) XML generation | Not built | Scenario B4.2's batch cascade (auto-classification, auto-freeze, STR task creation, ambiguous review queue) is fully implemented and tested. Actual FIU-IND-format XML generation is out of scope — the spec references "FIU-IND's prescribed XML format" but does not provide that schema anywhere in the document. |

---

## Documentation Index

- `/docs/adr/` — Architecture Decision Records
- `/docs/architecture/` — System diagram, ER diagram, state machine diagram, sequence diagrams
- `/docs/api/openapi.yaml` — Full API specification
- `/docs/runbook.md` — Operational procedures
- `/docs/ai-usage.md` — AI-assisted development disclosure per Section E5