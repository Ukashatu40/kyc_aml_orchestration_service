<!-- docs/adr/ADR-006-dpdp-layered-erasure.md -->
# ADR-006: Layered DPDP Erasure over Binary Delete/Retain

## Context

DPDP Act Section 8(7) grants customers a right to erasure, but PMLA Section 12 mandates 5-year post-relationship retention of KYC/transaction/audit records. These are in direct tension for any customer whose relationship recently ended. A binary "erase everything" or "retain everything" response to an erasure request satisfies neither obligation correctly.

## Decision

`LegalHoldEvaluator` computes all active holds (PMLA, active loans, open investigations, pending litigation) against a customer at request time. `categoriseDataForErasure()` splits data into PMLA-required categories (retained wholesale if ANY hold is active) versus always-eligible categories (marketing preferences, communication history, etc. — anonymised immediately regardless of hold status). `RequestDataErasureUseCase` executes what's eligible now, schedules the rest via `TimerService` for the latest hold's expiry, and generates a transparent customer-facing explanation.

## Consequences

**Positive:** `request-data-erasure.use-case.spec.ts` and the B4.3 scenario integration test (`b4-3-dpdp-erasure.spec.ts`) reproduce the spec's exact worked example — a loan closed 18 months ago correctly computes ~3.5 years of remaining PMLA hold, executes partial anonymisation, and schedules the remainder — with each of the scenario's six lettered sub-requirements (a)–(f) mapped to its own dedicated assertion.

**Negative — genuine model limitation, not hidden:** the "always-eligible" categories (marketing preferences, communication history, behavioural data, supplementary documents) aren't modeled as real fields anywhere in the `Customer` entity or Prisma schema; only core KYC PII exists as an actual encrypted column. The use case correctly *identifies and reports* these categories as eligible in its audit trail and customer response, but there's no field to actually anonymise for them in this project's data model. Only the full-erasure path (zero holds → `Customer.anonymise()`) has a concrete, testable effect on real entity data.

## Alternatives Considered

**Refuse all erasure requests citing PMLA:** Rejected — fails the DPDP obligation entirely for data that genuinely isn't PMLA-relevant.

**Erase everything on any request:** Rejected — directly violates PMLA Section 12's mandatory retention, exactly the "Ignoring the PMLA Exemption" anti-pattern the spec calls out (p.38).