<!-- docs/adr/ADR-002-event-sourced-audit-trail.md -->
# ADR-002: Event Sourcing for Audit Trail over CRUD with Audit Table

## Context

Regulatory requirements (RBI KYC Master Direction, PMLA) demand complete, immutable audit trails for every customer's verification lifecycle. Two approaches: (a) standard CRUD with a separate trigger-based audit table logging changes after the fact, or (b) event sourcing where every state change is itself the persisted record.

## Decision

Event sourcing via the `AuditEvent` domain entity (`src/domain/entities/audit-event.entity.ts`), persisted through `PrismaAuditEventRepository`. Every meaningful state change — document upload, state machine transition, risk recalculation, AML disposition — is captured as an immutable event with a SHA-256 hash chaining it to its predecessor per customer.

## Consequences

**Positive:** Complete audit trail by construction, not bolted on — `state-machine-side-effects.ts`'s handler writes an audit event for every single state transition automatically, so no code path can change a customer's status without leaving a record. Tamper evidence via the hash chain is directly testable and tested: `prisma-audit-event.repository.spec.ts` proves both content tampering (a modified `event_hash`) and chain-splicing (a deleted middle event) are independently detectable via `verifyChainIntegrity()`. Reinforced at the database level, not just the application: the `trg_audit_events_no_update`/`trg_audit_events_no_delete` triggers reject mutation even for a raw SQL call that bypasses the repository entirely — proven directly in the integration test suite.

**Negative:** Storage grows monotonically — `audit_events` rows are never deleted, by design (except the DPDP-exempted categories per ADR-006). Query patterns need the right indexes (`idx_audit_events_customer_trail`) to stay fast as volume grows; no materialized read-model projections were built, since this project's scope didn't need dashboard-style aggregate queries.

## Alternatives Considered

**CRUD + trigger-based audit table:** Simpler, but the audit record becomes secondary to the "real" data — a bug in trigger logic silently produces gaps. Rejected: the spec's own "Mutable Audit Trail" pitfall (p.37) specifically warns against treating the audit trail as anything other than the append-only source of truth.