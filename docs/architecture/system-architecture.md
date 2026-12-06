<!-- docs/architecture/system-architecture.md -->
# System Architecture Diagram

Seven-layer hexagonal architecture per the spec's Technical Specifications section. Color coding matches the spec's convention: blue = domain layer, green = application layer, orange = infrastructure adapters.

```mermaid
graph TB
    subgraph API["API Gateway Layer"]
        direction LR
        KycC[KycController]
        AmlC[AmlController]
        RiskC[RiskController]
        ErasureC[DataErasureController]
        WebhookC[WebhooksController]
        Guards[JwtAuthGuard / RolesGuard]
        Filter[DomainExceptionFilter]
    end

    subgraph APP["Application Layer — Use Cases + Ports"]
        direction LR
        UC1[InitiateKycUseCase]
        UC2[UploadKycDocumentUseCase]
        UC3[ProcessWebhookUseCase]
        UC4[RecalculateRiskScoreUseCase]
        UC5[DisposeAmlAlertUseCase]
        UC6[RequestDataErasureUseCase]
        WFE[WorkflowEngine]
        Ports["Ports: KycVendorPort, AuditTrailPort,<br/>CustomerRepositoryPort, KmsPort, etc."]
    end

    subgraph DOM["Domain Layer — Zero Infrastructure Dependencies"]
        direction LR
        SM[VerificationStateMachine<br/>18 guarded transitions]
        Customer[Customer / Document /<br/>VerificationRequest / AuditEvent]
        Risk[RiskScoringEngine]
        LegalHold[LegalHoldEvaluator]
        TierSel[TierSelector]
    end

    subgraph VAL["Vendor Abstraction Layer"]
        direction LR
        DGL[DigilockerAdapter]
        CKYC[CkycAdapter]
        VKYC[VideoKycAdapter]
        AML[AmlScreeningAdapter]
        Factory[VendorAdapterFactory]
        CB["CircuitBreaker<br/>(one per vendor)"]
    end

    subgraph STORE["Document Storage + Encryption"]
        direction LR
        DSS[DocumentStorageService]
        ENC[EncryptionService]
        KMS[LocalFileKms]
    end

    subgraph AUDIT["Audit Trail Service"]
        direction LR
        AER[PrismaAuditEventRepository]
        HashChain["SHA-256 Hash Chain<br/>+ DB append-only trigger"]
    end

    subgraph DB["PostgreSQL"]
        direction LR
        Tables["customers, verification_requests,<br/>documents, audit_events, ..."]
    end

    API --> APP
    APP --> DOM
    APP --> VAL
    APP --> STORE
    APP --> AUDIT
    VAL --> Factory
    Factory --> DGL & CKYC & VKYC & AML
    DGL & CKYC & VKYC & AML --> CB
    STORE --> ENC --> KMS
    AUDIT --> AER --> DB
    DOM -.->|"ports only, never concrete classes"| APP

    classDef domainStyle fill:#4A90D9,color:#fff,stroke:#2E5C8A
    classDef appStyle fill:#5CB85C,color:#fff,stroke:#3D7A3D
    classDef infraStyle fill:#F0AD4E,color:#fff,stroke:#B8860B

    class DOM,SM,Customer,Risk,LegalHold,TierSel domainStyle
    class APP,UC1,UC2,UC3,UC4,UC5,UC6,WFE,Ports appStyle
    class VAL,STORE,AUDIT,DGL,CKYC,VKYC,AML,Factory,CB,DSS,ENC,KMS,AER,HashChain infraStyle
```

![system-architecture](./system-architecture.png)

## Layer Responsibilities

| Layer | Responsibility | Key Files |
|---|---|---|
| API Gateway | Auth, validation, routing, standardized error responses | `src/api/**/*.controller.ts` |
| Application | Orchestration via use cases; depends only on ports | `src/application/use-cases/`, `src/application/ports/` |
| Domain | Pure business logic, zero I/O | `src/domain/` |
| Vendor Abstraction | Per-vendor adapters behind one interface | `src/infrastructure/vendors/` |
| Document Storage | Envelope encryption + blob storage | `src/infrastructure/storage/`, `src/infrastructure/encryption/` |
| Audit Trail | Append-only, hash-chained event log | `src/infrastructure/audit/` |
| Persistence | Prisma repositories | `src/infrastructure/persistence/` |
