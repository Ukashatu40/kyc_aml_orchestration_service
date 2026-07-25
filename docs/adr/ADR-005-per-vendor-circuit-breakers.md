<!-- docs/adr/ADR-005-per-vendor-circuit-breakers.md -->
# ADR-005: Circuit Breaker per Vendor Adapter over Global Retry

## Context

The four vendors have meaningfully different reliability profiles per their documented SLAs (Digilocker: fast, occasional outages; CKYC: consistently slow, P95 5s spiking to 30s; Video KYC: session-based, variable; AML: generally reliable). A single global retry/circuit-breaking policy would either be too aggressive for CKYC's normal slowness or too lenient for a genuine Digilocker outage.

## Decision

Each vendor adapter gets its own `CircuitBreaker` instance with independently tunable thresholds, configured per-vendor in `config/vendors/vendors.yml` — CKYC's `minimumRequestsInWindow` is set lower (2, vs. 5 for the others) since its baseline slowness means fewer samples are needed to detect a genuine problem.

## Consequences

**Positive:** `vendor-adapter.factory.spec.ts` directly proves vendor circuit breakers are independent instances (`dglCb).not.toBe(ckycCb)`), so a Digilocker outage cannot spuriously trip CKYC's breaker or vice versa. The B4.1 scenario integration test (`b4-1-vendor-outage.spec.ts`) exercises the full lifecycle — CLOSED → OPEN under sustained failure, short-circuiting without touching the dead vendor again, HALF_OPEN probing, and automatic recovery to CLOSED — against real timing, not just mocked state transitions.

**Negative:** More configuration surface — four independently-tunable threshold sets instead of one. Each vendor's circuit breaker behavior needs its own reasoning about appropriate thresholds rather than a single global default.

## Alternatives Considered

**One global circuit breaker for all vendor calls:** Rejected — a single slow-but-healthy CKYC response would count against the same failure budget as an actual Digilocker outage, causing incorrect and confusing circuit trips across unrelated vendors.