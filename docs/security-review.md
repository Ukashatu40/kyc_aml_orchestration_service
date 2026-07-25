<!-- docs/security-review.md -->
# Security Review

Self-assessment against the spec's Security Requirements Checklist (p.44-45).

| Requirement | Implementation | Status |
|---|---|---|
| No secrets in source code | All secrets via `.env` / environment variables (`.env.example` documents required vars, `.env` is gitignored) | ✅ Implemented. **Gap:** no automated secret-scanning in CI, since no CI pipeline was built this project — manual review only. |
| No PII in log files | `DomainExceptionFilter` never logs request bodies; unhandled errors log only the error object and correlation ID | ⚠️ Partial. No dedicated PII-redaction middleware was built for general request/response logging (Fastify's built-in logger is used as-is via `new FastifyAdapter({ logger: true })`), so a raw request body containing PII could theoretically appear in Fastify's own access logs. Worth hardening before production. |
| Encryption at rest for documents | AES-256-GCM envelope encryption, `EncryptionService` + `LocalFileKms` | ✅ Implemented and tested (19 tests including tamper detection). **Gap:** `LocalFileKms` is a local simulation, not a real KMS — see ADR-003. |
| Encryption at rest for PII columns | `Customer.fullNameEncrypted`/`dateOfBirthEncrypted` are `BYTEA` columns, encrypted before persistence | ✅ Implemented via the same `EncryptionService`. |
| Authentication on all endpoints | `JwtAuthGuard` applied globally via `APP_GUARD`; `@Public()` exempts only webhook endpoints (which authenticate via HMAC instead) | ✅ Implemented and tested — e2e tests confirm 401 on missing/invalid tokens. |
| Role-based access control | `RolesGuard` + `@Roles()` decorator, applied globally | ✅ Implemented and tested — e2e tests confirm 403 for insufficient role, including the AML disposition endpoint's compliance-officer-only restriction. |
| Input validation on all endpoints | `class-validator` DTOs + global `ValidationPipe` (`whitelist: true, forbidNonWhitelisted: true`) | ✅ Implemented. Fixed during Day 7 to use real DTO classes instead of TypeScript intersection/inline-literal types, which Swagger/validation couldn't reflect on — see ADR-007-adjacent commit history. |
| SQL injection prevention | Parameterized queries via Prisma's query builder throughout; raw SQL (`$executeRawUnsafe`) used only in test cleanup and the append-only trigger migration, never in application request-handling code paths | ✅ No user input reaches `$executeRawUnsafe` anywhere in the request-handling path. |
| HMAC verification on webhooks | `verifyHmacSignature()` (constant-time via `timingSafeEqual`), applied in `VideoKycAdapter.handleCallback` and `AmlScreeningAdapter.handleCallback` | ✅ Implemented and tested. |
| Tamper-evident audit trail | SHA-256 hash chain + DB-level append-only trigger (defense in depth — both an application-layer guarantee via `AuditTrailPort`'s narrow interface and a DB-layer guarantee via `trg_audit_events_no_update`/`no_delete`) | ✅ Implemented and directly tested, including a test proving the DB trigger holds even for a raw SQL call bypassing the repository entirely. |
| Rate limiting | **Not implemented.** No `@nestjs/throttler` or equivalent is wired anywhere. | ❌ Gap. The spec's Retry and Backoff Specification table covers outbound vendor call retries thoroughly (implemented), but inbound API rate limiting per client was not built. |
| Correlation ID propagation | UUID v4 per request via a Fastify `onRequest` hook (not Nest's generic middleware — see the bug found and fixed during Day 6, documented in `/docs/ai-usage.md`), present in every error response and several success responses | ✅ Implemented and tested. |
| Secure key rotation | `LocalFileKms.rotateKek()` — new KEK version created, existing wrapped DEKs remain valid under their original version, no document re-encryption required | ✅ Implemented and tested. No scheduled/automatic rotation trigger exists — rotation is a manual method call today, not a cron job. |

## Additional Findings from This Build

**Authentication bypass risk avoided, not present:** early in webhook controller development, care was taken that `@Public()` is applied narrowly to exactly the three vendor webhook routes, not broadly — confirmed via the e2e test suite's explicit check that non-webhook endpoints still reject unauthenticated requests.

**Generic error messages, no information leakage:** `JwtAuthGuard` never distinguishes "expired" from "malformed" from "invalid signature" in its response (`InvalidTransitionError` and `VendorNormalisedError` similarly never leak vendor-specific error codes or raw exception details to the client) — matching the spec's Error Taxonomy table's explicit requirement (p.39), and directly tested in `jwt-auth.guard.spec.ts`.

## Not Assessed / Out of Scope for This Review

- Dependency vulnerability scanning (`npm audit` or equivalent) was not run as part of this review.
- No penetration testing or fuzzing was performed.
- `LocalFileKms`'s file permissions (`mode: 0o600`) limit read access at the OS level but this wasn't independently verified across different deployment environments.