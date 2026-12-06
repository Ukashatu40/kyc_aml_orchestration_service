<!-- docs/architecture/state-machine-diagram.md -->
# Verification State Machine

All 18 transitions from `src/domain/state-machine/verification-state-machine.ts`, matching the spec's State Machine Formal Specification table exactly.

```mermaid
stateDiagram-v2
    [*] --> NOT_STARTED
    NOT_STARTED --> INITIATED: kyc.initiated
    INITIATED --> DOCUMENTS_PENDING: docs.requested
    DOCUMENTS_PENDING --> DOCUMENTS_RECEIVED: doc.uploaded
    DOCUMENTS_PENDING --> EXPIRED: timer.48h
    DOCUMENTS_RECEIVED --> VERIFICATION_IN_PROGRESS: verify.start
    VERIFICATION_IN_PROGRESS --> VENDOR_CALLBACK_AWAITED: vendor.async
    VENDOR_CALLBACK_AWAITED --> VERIFICATION_IN_PROGRESS: callback.rcvd
    VENDOR_CALLBACK_AWAITED --> ESCALATED_TO_MANUAL: timer.72h
    VERIFICATION_IN_PROGRESS --> VERIFICATION_IN_PROGRESS: step.passed
    VERIFICATION_IN_PROGRESS --> VERIFICATION_IN_PROGRESS: step.retry
    VERIFICATION_IN_PROGRESS --> VERIFIED: all.passed
    VERIFICATION_IN_PROGRESS --> REJECTED: step.failed
    VERIFICATION_IN_PROGRESS --> ESCALATED_TO_MANUAL: risk.elevated
    VERIFIED --> RE_VERIFICATION_REQUIRED: risk.changed
    VERIFIED --> RE_VERIFICATION_REQUIRED: reg.update
    RE_VERIFICATION_REQUIRED --> INITIATED: reverify.init

    NOT_STARTED --> SUSPENDED: compliance.freeze
    INITIATED --> SUSPENDED: compliance.freeze
    DOCUMENTS_PENDING --> SUSPENDED: compliance.freeze
    VERIFICATION_IN_PROGRESS --> SUSPENDED: compliance.freeze
    VERIFIED --> SUSPENDED: compliance.freeze
    ESCALATED_TO_MANUAL --> SUSPENDED: compliance.freeze
    SUSPENDED --> [*]: compliance.lift (restores prior state)

    REJECTED --> [*]
    EXPIRED --> [*]
```

![state-machine-diagram](./state-machine-diagram.png)

![state-machine-diagram](./state-machine-diagram.png)

## Guard Conditions

Every transition validates a guard before executing (see `verification-state-machine.ts`'s `TRANSITIONS` table for the exact predicate). Examples:

- `timer.48h` (DOCUMENTS_PENDING → EXPIRED): `hoursSinceDocumentRequest >= 48`
- `all.passed` (→ VERIFIED): `allStepsPassed === true`
- `compliance.freeze` (ANY → SUSPENDED): `hasLegalOrRegulatoryOrder === true`

## Design Note: `compliance.lift`'s Dynamic Target

`compliance.lift` doesn't transition to a fixed state — it restores whatever state preceded the `compliance.freeze` that suspended the account (tracked internally via `stateBeforeSuspension`). This is why the diagram shows `SUSPENDED --> [*]` with an annotation rather than a fixed arrow: the actual target is resolved at runtime, tested explicitly in `verification-state-machine.spec.ts`'s "restores the exact pre-freeze state after lift, even for a non-default state" test.
