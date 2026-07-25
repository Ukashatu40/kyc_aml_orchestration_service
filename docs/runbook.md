<!-- docs/runbook.md -->
# Operational Runbook

## Vendor Certificate Expiry (CKYC)

**Trigger:** `CkycAdapter` throws `AUTHENTICATION_ERROR` with `vendorErrorCode: 'certificate-expired'`, or a monitoring alert fires for certificate expiry within 30 days.

**Impact:** All CKYC operations (search, download, upload) fail immediately — `CkycAdapter.assertCertificateNotExpired()` guards every call. Full KYC and EDD workflows queue at their CKYC steps until resolved.

**Known limitation:** proactive 60/30/7-day advance alerting is not implemented — see README's Known Limitations table. Currently, expiry is only caught reactively at call time.

**Steps:**
1. Check the expiry date configured for CKYC in `config/vendors/vendors.yml` (`settings.certificateExpiryDate`).
2. Submit a renewal request to the CERSAI portal.
3. Update `CKYC_CLIENT_CERT_PATH`/`CKYC_CLIENT_KEY_PATH` env vars with the new certificate.
4. Update `certificateExpiryDate` in `config/vendors/vendors.yml` and redeploy — `VendorAdapterFactory` reads this at construction time, so a running process needs a restart to pick up the change.
5. Verify via `GET /api/v1/health/vendors` (once built — see Known Limitations) or a direct `CkycAdapter.getHealthStatus()` call.

**Prevention:** implement the proactive alerting timer described in Section E of the spec — a `TimerService.scheduleFixedTimer` call at 60/30/7 days before `certificateExpiryDate`, wired to `NotificationPort`.

## Hash Chain Integrity Failure

**Trigger:** `PrismaAuditEventRepository.verifyChainIntegrity(customerId)` returns `{ valid: false, brokenAtEventId: <id> }`.

**Severity:** CRITICAL — potential data tampering or an application bug. Regulatory exposure, since the audit trail for the affected customer can no longer be trusted for an RBI inspection.

**Steps:**
1. Do NOT modify anything. Preserve the current state of `audit_events` for the affected `customer_id`.
2. Identify the break: `verifyChainIntegrity` returns the exact `eventId` where either the event's own hash fails `verifyOwnIntegrity()` (content tampering) or its `previousEventHash` doesn't match its predecessor's actual hash (chain-splicing — likely a deleted middle event, since the DB trigger prevents direct row deletion under normal application access).
3. Investigate: was `audit_events` accessed directly (bypassing the application, e.g. via `$executeRawUnsafe` with the trigger manually disabled)? Check Postgres logs for `ALTER TABLE audit_events DISABLE TRIGGER` statements outside of test/migration contexts.
4. If tampering is suspected: preserve evidence, escalate to security/legal per your organization's incident response process.
5. If it's an application bug (e.g., a code path that somehow constructed an `AuditEvent` without going through `PrismaAuditEventRepository.recordEvent`): identify and fix the code path, then document the incident.
6. File an incident report.

## Mass Re-Verification Due to Regulatory Change

**Trigger:** A new regulatory requirement applies to a category of existing, already-verified customers.

**Steps:**
1. Determine the affected customer population (by tier, product type, or risk profile) via `CustomerRepositoryPort.findDueForReVerification` or a custom query.
2. Create or update the relevant `config/workflows/*.yml` to reflect the new requirement.
3. For each affected customer's active `VerificationRequest`, drive the state machine's `reg.update` event (from `VERIFIED`) to transition to `RE_VERIFICATION_REQUIRED`.
4. Monitor progress; `RecalculateRiskScoreUseCase`/`InitiateKycUseCase` patterns apply for the re-verification workflow itself.

**Known limitation:** no batch/bulk API endpoint currently exists for triggering this across many customers at once — each would need an individual call today.

## AML Screening Provider Switchover

**Trigger:** Contract with GlobalWatch expires; a new AML vendor is selected.

**Impact:** Zero, if the vendor abstraction layer holds — this is the direct claim ADR-001 makes and `vendor-adapter.factory.spec.ts` tests.

**Steps:**
1. Implement a new adapter class implementing `KycVendorPort`, following the pattern in `src/infrastructure/vendors/aml-screening/aml-screening.adapter.ts`.
2. Add its config block to `config/vendors/vendors.yml`.
3. Run the contract test suite (`test/contract/kyc-vendor-port.contract.spec.ts`) against the new adapter to confirm it conforms to the port.
4. Update `VendorAdapterFactory.buildAdapter()`'s switch statement to construct the new adapter for `VendorType.AML_SCREENING`.
5. Deploy. Total application code changes: one new adapter class, one factory case, one config entry — zero changes to `WorkflowEngine`, use cases, or controllers.

## Local KMS Keystore Corruption (Development Only)

**Trigger:** `LocalFileKms` logs `[LocalFileKms] Keystore file ... was malformed — regenerating`.

**Impact:** None in dev/test — `LocalFileKms` self-heals automatically per ADR-003's consequences section. Any documents encrypted under the previous (now-lost) local KEK become undecryptable, but since this only ever happens in local development against non-production data, this is expected and safe.

**Production note:** in a real deployment using a real KMS (not `LocalFileKms`), an equivalent corruption event would be a serious incident requiring the procedures in "Hash Chain Integrity Failure" above, not a self-heal — `LocalFileKms` explicitly refuses to self-heal when `NODE_ENV=production`.

## Database Connection Failure

**Trigger:** Postgres unreachable — the application's hard dependency.

**Impact:** Full outage. `GET /api/v1/health` (once implemented per the spec's Health Check Design section — see Known Limitations) would report `UNHEALTHY`.

**Steps:**
1. Check `docker ps` / your Postgres hosting provider's status.
2. Check `DATABASE_URL` connectivity: `npx prisma db pull` as a quick reachability test.
3. Restart the database service.
4. Application recovers automatically on next request once the connection is restored — Prisma's connection pool retries transparently; no application restart needed for a transient DB blip.

## Known Limitations Affecting Operations

See the README's Known Limitations table for the full list. Operationally relevant highlights: no real vendor sandbox clients (every vendor call in a live deployment would need those built first), no BullMQ-backed async webhook processing (webhooks currently process synchronously inline, so a slow vendor callback handler blocks that HTTP response rather than being queued), and no `/api/v1/health` or `/api/v1/health/vendors` endpoints yet despite being referenced in this runbook and the spec's Internal APIs table.