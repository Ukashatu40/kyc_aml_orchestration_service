<!-- docs/adr/ADR-008-multi-jurisdiction-extensibility.md -->
# ADR-008: Jurisdiction as a First-Class Dimension, Proven by Adding Nigeria

## Context

ADR-001 (hexagonal architecture), ADR-004 (YAML workflow configuration) and ADR-005 (per-vendor circuit breakers) all claim that a new regulatory regime can be added by configuration plus new adapter/strategy classes, without touching the orchestration or workflow engine. That claim had only ever been exercised within one country: swapping one Indian vendor for another is a weaker test than adding a different country's entire framework, where tier definitions, identity primitives, data-protection law and the financial-intelligence reporting authority all differ.

Nigeria was chosen as the second jurisdiction because every moving part has a direct but non-identical counterpart: CBN Tiered KYC (circular FPR/DIR/CIR/01/001, 2013, as amended) versus RBI's Minimum/Full/EDD; BVN (NIBSS) and NIN (NIMC) versus Digilocker/Aadhaar; NDPA 2023 Section 37 versus DPDP Section 8(7); the Money Laundering (Prevention and Prohibition) Act 2022 versus PMLA; NFIU versus FIU-IND. Two approaches were considered: (a) thread Nigeria's concepts through the existing India-only tier enum and flat tier-order logic, or (b) make jurisdiction an explicit domain dimension that scopes tiers, retention holds and reporting authority.

## Decision

Jurisdiction (`Jurisdiction.INDIA | NIGERIA`) is a first-class value on `Customer`, defaulting to INDIA so every pre-existing row and test keeps its behaviour. The additions are:

- **Tiers:** `CBN_TIER_1/2/3` join `KycTier`. "Which tier is higher" moves into one `TIER_ORDER_BY_JURISDICTION` map (`tier-order.ts`), replacing three duplicated India-only `[MINIMUM, FULL, EDD]` arrays in `initiate-kyc.use-case.ts`, `escalate-kyc-tier.use-case.ts` and `customer.entity.ts`. An India FULL customer and a Nigeria CBN_TIER_2 customer are not comparable on one ladder.
- **Tier selection:** `CbnTierSelector` assigns tiers from which identity checks completed (BVN or NIN → Tier 1; BVN+NIN → Tier 2; plus address, or any PEP → Tier 3), not from loan amount as India's `TierSelector` does. It is a standalone class, deliberately without a shared interface: nothing calls the two selectors polymorphically yet, so an abstraction would have no caller.
- **Workflows:** one `CbnTieredKycStrategy` class parametrized by tier, backed by `cbn-tier-1/2/3.yml`, registered in the same `Record<KycTier, VerificationStrategy>` that drives `WorkflowConfigProvider` (this also made the previously dead `VerificationStrategy` classes the live runtime path).
- **Vendors:** `BvnAdapter` and `NinAdapter` implement `KycVendorPort`, are wrapped in per-vendor circuit breakers by the existing factory, and pass the same shared contract suite as the four original adapters.
- **Erasure:** a `NIGERIA_AML_ACT` legal hold alongside `PMLA`, using the same 5-year-from-relationship-end rule. The hold is named for the AML statute that creates it, not for NDPA: NDPA grants the erasure right and the AML Act is what overrides it, exactly mirroring DPDP/PMLA.
- **Reporting:** STR preparation tasks carry a `reportingAuthority` (`FIU-IND` or `NFIU`) derived from the customer's jurisdiction.

## Consequences

**Positive:** The claim is now backed by a diff rather than an assertion. `WorkflowEngine`, `VerificationStateMachine`, the workflow YAML schema and loader, `CircuitBreaker`, `VendorStepExecutor` and the audit trail needed no changes for Nigeria. Adding the two vendors was a new directory each plus one `case` in the exhaustive factory switch (TypeScript's `never` check made omitting it a compile error), one `vendors.yml` entry and one harness in the contract test. The tier-order de-duplication fixed a latent maintenance hazard independent of Nigeria.

**Negative:** The shared `KycTier` enum now mixes both countries' tiers, so any new exhaustive `Record<KycTier, ...>` must list all six; the compiler enforces this but it is real friction. Several schema fields are India-flavoured and merely vestigial for Nigeria (`ckycUpload` in the workflow YAML is read by no code but is required by the shared type). Nigeria has no CKYC-equivalent central registry in scope, so CBN workflows omit that step rather than fake one. There is no Nigeria-specific onboarding HTTP endpoint: `CbnTierSelector` is tested domain logic, but `InitiateKycUseCase` still takes India's command shape. As with the original four vendors, BVN/NIN use placeholder transport clients that throw on call; the adapter logic is real and contract-tested, the wire transport is not built. NIBSS and NIMC publish no per-code error taxonomy comparable to the original spec's tables, so the BVN/NIN error maps are illustrative representative codes with a default fallback, and the CBN limit figures (illustrative: Tier 1 ₦30,000/day and ₦300,000 balance; Tier 2 ₦200,000/₦500,000; Tier 3 ₦1,000,000/₦5,000,000) are CBN-revisable and not enforced anywhere here.

## Alternatives Considered

**Fold Nigeria into the existing tier enum with no jurisdiction dimension:** Least code, but forces one global tier ladder where "upgrade" is meaningless across countries and makes retention-hold and reporting-authority selection depend on tier names. REJECTED.

**Separate deployable per jurisdiction:** Maximum isolation, but duplicates the engine, state machine and audit trail the project's value rests on, and contradicts ADR-001's single-orchestration-layer premise. REJECTED for scope and coherence; remains a valid evolution path if regulators demanded data residency separation.

**A `TierSelectorPort` plus factory keyed by jurisdiction:** Architecturally tidy but speculative: no caller selects a tier generically across jurisdictions today. Deferred until a second consumer exists.
