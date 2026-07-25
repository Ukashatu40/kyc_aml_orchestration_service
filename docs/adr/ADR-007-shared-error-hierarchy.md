<!-- docs/adr/ADR-007-shared-error-hierarchy.md -->
# ADR-007: Shared NotFoundError/ValidationError Base Classes for Exception Handling

## Context

Early implementation had each use case define its own bespoke error class (`CustomerNotFoundError` in `initiate-kyc.use-case.ts`, a *separately defined, same-named* `CustomerNotFoundError` in `recalculate-risk-score.use-case.ts`, `KycStatusNotFoundError`, `WebhookRequestNotFoundError`, and so on). `DomainExceptionFilter` checked for these by individual class reference. This meant every new use case's error class was invisible to the filter unless someone remembered to add a matching branch — discovered during e2e testing when several endpoints returned generic 500s for what should have been clean 404s, because the filter's `instanceof` check against one `CustomerNotFoundError` class silently failed to match the *other*, differently-scoped class of the same name.

## Decision

Introduced two shared base classes, `NotFoundError` and `ValidationError` (`src/application/errors/`), which every use case's specific error classes now extend. `DomainExceptionFilter` checks against these two base classes instead of an ever-growing list of individually-named errors.

## Consequences

**Positive:** Any future use case's `SomethingNotFoundError extends NotFoundError` is automatically handled correctly with zero filter changes — the exact scalability property the original per-class approach lacked. This is a genuine bug found and fixed during this build, not a hypothetical design concern — worth noting as a real example of the "several minor bugs found and fixed through the AI-assisted iterative process" disclosed in `/docs/ai-usage.md`.

**Negative:** None significant — this is a strict improvement with no real trade-off.

## Alternatives Considered

**Maintain the filter's per-class list, just add every missing one:** Would have fixed the immediate bug but left the same structural fragility for the next new use case. Rejected in favor of the systemic fix.