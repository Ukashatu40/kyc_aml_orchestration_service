<!-- docs/architecture/sequence-diagrams.md -->
# Sequence Diagrams

## Minimum KYC — Happy Path

```mermaid
sequenceDiagram
    participant C as Customer
    participant API as API Gateway
    participant IK as InitiateKycUseCase
    participant SM as StateMachine
    participant UK as UploadKycDocumentUseCase
    participant WFE as WorkflowEngine
    participant DGL as DigilockerAdapter
    participant AML as AmlScreeningAdapter
    participant AT as AuditTrail

    C->>API: POST /kyc/initiate
    API->>IK: execute(customerId, loanAmount=30000)
    IK->>SM: apply(kyc.initiated)
    SM->>AT: record StateTransition
    IK->>SM: apply(docs.requested)
    SM->>AT: record StateTransition
    IK-->>C: 201 {tier: MINIMUM, status: DOCUMENTS_PENDING}

    C->>API: POST /kyc/{id}/documents (Aadhaar)
    API->>UK: execute(documentType=AADHAAR, bytes)
    UK->>AT: record DocumentUploaded
    UK->>SM: apply(doc.uploaded)
    Note over UK: all mandatory docs present
    UK->>SM: apply(verify.start)
    UK->>WFE: executeWorkflow(minimum-kyc config)
    WFE->>DGL: initiateVerification + fetchResult
    DGL-->>WFE: success
    WFE->>AML: initiateVerification + fetchResult
    AML-->>WFE: success, zero matches
    WFE-->>UK: allStepsSucceeded=true
    UK->>SM: apply(all.passed)
    SM->>AT: record StateTransition -> VERIFIED
    UK-->>C: 201 {status: VERIFIED}
```

![Minimum KYC — Happy Path](./sequence-minimum-kyc-happy-path.png)

![Minimum KYC — Happy Path](./sequence-minimum-kyc-happy-path.png)

## Full KYC — CKYC Existing Record Branch

```mermaid
sequenceDiagram
    participant UK as UploadKycDocumentUseCase
    participant WFE as WorkflowEngine
    participant CKYC as CkycAdapter
    participant DGL as DigilockerAdapter
    participant AML as AmlScreeningAdapter

    UK->>WFE: executeWorkflow(full-kyc config)
    WFE->>CKYC: ckyc-search step
    CKYC-->>WFE: success, source=CKYC_EXISTING_RECORD
    Note over WFE: ckycRecordFound=true flag set
    WFE->>DGL: digilocker-fetch step (guard: !ckycRecordFound)
    Note over WFE: SKIPPED — guard evaluates false
    WFE->>AML: full-aml-screen step
    AML-->>WFE: success
    WFE->>CKYC: ckyc-upload step (guard: !ckycRecordFound)
    Note over WFE: SKIPPED — record already exists
    WFE-->>UK: allStepsSucceeded=true
```

![Full KYC — CKYC Existing Record Branch](./sequence-full-kyc-ckyc-existing-record-branch.png)

![Full KYC — CKYC Existing Record Branch](./sequence-full-kyc-ckyc-existing-record-branch.png)

## EDD — Async Video KYC + Manual Compliance Review

```mermaid
sequenceDiagram
    participant UK as UploadKycDocumentUseCase
    participant SM as StateMachine
    participant WFE as WorkflowEngine
    participant VKYC as VideoKycAdapter
    participant TS as TimerService
    participant WH as WebhooksController
    participant PW as ProcessWebhookUseCase

    UK->>WFE: executeWorkflow(edd config)
    WFE->>VKYC: video-kyc-session step (isAsync)
    VKYC-->>WFE: initiated, awaitingCallback=true
    WFE-->>UK: result.awaitingCallback=true
    UK->>SM: apply(vendor.async)
    SM-->>UK: state=VENDOR_CALLBACK_AWAITED
    UK->>TS: scheduleFixedTimer(VENDOR_CALLBACK_TIMEOUT, 72h)

    Note over VKYC: ... customer completes video session ...

    VKYC->>WH: POST /webhooks/v1/video-kyc/callback
    WH->>PW: execute(webhook payload)
    PW->>VKYC: handleCallback (HMAC verified, idempotent)
    VKYC-->>PW: success
    PW->>TS: cancelAllForCustomer(VENDOR_CALLBACK_TIMEOUT)
    PW->>SM: apply(callback.rcvd)
    SM-->>PW: state=VERIFICATION_IN_PROGRESS
    PW->>WFE: executeWorkflow (resume remaining steps)
    Note over WFE: reaches compliance-officer-review (manual step)
    WFE-->>PW: awaitingManualStep=true
    PW->>SM: apply(risk.elevated)
    SM-->>PW: state=ESCALATED_TO_MANUAL
```

![EDD — Async Video KYC + Manual Compliance Review](./sequence-edd-async-video-kyc-manual-compliance-review.png)

![EDD — Async Video KYC + Manual Compliance Review](./sequence-edd-async-video-kyc-manual-compliance-review.png)

## Scenario B4.1 — Vendor Outage and Circuit Breaker

```mermaid
sequenceDiagram
    participant O as Orchestration
    participant CB as CircuitBreaker
    participant DGL as Digilocker API

    loop 5 consecutive failures
        O->>CB: execute(initiateVerification)
        CB->>DGL: call
        DGL-->>CB: 503 service-unavailable
        CB-->>O: VENDOR_UNAVAILABLE
    end
    Note over CB: failure rate >= 50% threshold met
    CB->>CB: transition CLOSED -> OPEN

    O->>CB: execute(initiateVerification)
    CB-->>O: "Circuit breaker OPEN" (DGL never called)

    Note over CB: openStateTimeoutMs elapses
    CB->>CB: transition OPEN -> HALF_OPEN

    O->>CB: execute(initiateVerification) [probe]
    CB->>DGL: call
    DGL-->>CB: success
    CB->>CB: transition HALF_OPEN -> CLOSED
    CB-->>O: success, normal service resumed
```

![Scenario B4.1 — Vendor Outage and Circuit Breaker](./sequence-scenario-b4-1-vendor-outage-and-circuit-breaker.png)

![Scenario B4.1 — Vendor Outage and Circuit Breaker](./sequence-scenario-b4-1-vendor-outage-and-circuit-breaker.png)

## Scenario B4.3 — DPDP Erasure Request

```mermaid
sequenceDiagram
    participant C as Customer
    participant API as DataErasureController
    participant UC as RequestDataErasureUseCase
    participant LHE as LegalHoldEvaluator
    participant AT as AuditTrail
    participant TS as TimerService

    C->>API: POST /data/erasure-request
    API->>UC: execute(relationshipEndDate=18mo ago)
    UC->>AT: record DataErasureRequested
    UC->>LHE: evaluate(context)
    LHE-->>UC: [{holdType: PMLA, expiryDate: +3.5yr}]
    Note over UC: Holds exist. Partial erasure only.
    UC->>UC: categoriseDataForErasure(holds)
    Note over UC: Marketing, communications and behavioural data erased. KYC, audit and transaction data retained.
    UC->>TS: scheduleCustomDurationTimer(DATA_ERASURE_DUE, +3.5yr)
    UC->>AT: record DataErasureExecuted
    UC-->>C: 201 {status: PARTIALLY_EXECUTED, legalHolds, customerResponse}
```

![Scenario B4.3 — DPDP Erasure Request](./sequence-scenario-b4-3-dpdp-erasure-request.png)

![Scenario B4.3 — DPDP Erasure Request](./sequence-scenario-b4-3-dpdp-erasure-request.png)
