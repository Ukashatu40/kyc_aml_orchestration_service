# AI-Assisted Development Disclosure

Per Section E5 of the assessment specification.

## Rule 1 — Review, Understanding, and Testing

Every AI-generated component in this repository was reviewed against the
specification, and every non-trivial piece of logic has corresponding unit
and/or integration tests written to verify its actual behavior rather than
its apparent correctness. Test failures encountered during development were
diagnosed and fixed iteratively — see the commit history for a trail of
bugs found through this process, including:

- A state machine transition bug (`step.failed` was applied from a state
  where it isn't defined) caught by the state machine's own guard
  rejections, not discovered through manual inspection.
- A Fastify-vs-Express middleware request-object identity bug, where
  Nest's generic `NestMiddleware` abstraction under the Fastify adapter
  hands middleware the raw Node request object rather than the
  `FastifyRequest` wrapper guards and controllers actually receive —
  diagnosed by tracing correlation IDs through the full request lifecycle
  in e2e tests until the mismatch was isolated.
- An error-class-identity collision where two unrelated use cases each
  defined their own same-named `CustomerNotFoundError`, causing the
  exception filter's `instanceof` check to silently fail for one of them
  — fixed by introducing shared `NotFoundError`/`ValidationError` base
  classes.
- A non-atomic local KMS keystore write that could leave a corrupted file
  on interrupted test runs — fixed with a temp-file-and-rename write
  pattern.

## Rule 2 — Architecture Decisions Are the Intern's Own Work

Pattern selection (hexagonal architecture, event sourcing for the audit
trail, envelope encryption, per-vendor circuit breakers, YAML-driven
workflow configuration) and their trade-offs are documented in
`/docs/adr/`. AI assistance was used for implementation — writing adapter
boilerplate, generating test fixtures, drafting the OpenAPI schema — not
for these design choices, which were directed and approved at each step.

## Rule 3 — Explainability

Every file in this repository was reviewed, and inline comments were
specifically requested and retained wherever a design decision deviates
from the specification's literal text, involves a genuine interpretation
call, or represents a known limitation — see the "Known Limitations"
table in the root README and inline comments throughout (e.g.
`upload-kyc-document.use-case.ts`'s note on bridging `awaitingManualStep`
onto the `risk.elevated` event, since the spec's 18-row transition table
has no dedicated event for a workflow hitting a manual review gate).

## Rule 4 — Components and Verification Method

| Component | AI-Assisted | Verification |
|---|---|---|
| Domain entities, value objects | Yes | Unit tests (customer, document, audit-event, verification-request entity specs) |
| Verification state machine | Yes | 54 tests covering all 18 valid transitions, 14+ guard rejections, atomicity, side-effect execution |
| Vendor adapters (4) + circuit breaker | Yes | 73 adapter unit tests + 24 contract tests + 11 circuit breaker tests, all against mocked HTTP/SOAP clients |
| Workflow engine | Yes | 23 tests covering sequential/parallel/conditional/manual/async step execution |
| Envelope encryption + local KMS | Yes | 19 tests including tamper detection (GCM auth failure), KEK rotation, memory hygiene |
| Prisma schema + audit trail hash chain | Yes | Integration tests against real Postgres, including a direct proof the append-only DB trigger holds even for a raw SQL call bypassing the repository |
| Risk scoring engine | Yes | 13 tests reproducing the spec's B4.4 worked example exactly (42+15+12=69) |
| Use cases (Initiate/Upload/ProcessWebhook/etc.) | Yes | Unit tests per use case + 5 scenario integration tests (B4.1, B4.3, B4.4, B4.5 with real depth; B4.2 partial) + 17 e2e tests through the full HTTP stack |
| Data erasure / DPDP compliance | Yes | 14 unit tests + 9 integration tests mapped to each of Scenario B4.3's six lettered sub-requirements |
| API layer, guards, DTOs | Yes | Controller unit tests + e2e tests through real JWT verification |

## Prompts

Development proceeded via an iterative, conversational process: each
component was requested with its relevant spec section referenced, built
with inline reasoning for any interpretation calls, tested, and — where
test runs surfaced bugs — debugged through actual error output rather than
speculation. The full conversational history constitutes the prompt
record; no single prompt log file was separately maintained, as the
iterative build-test-fix cycle IS the record of what was asked and how it
was verified.