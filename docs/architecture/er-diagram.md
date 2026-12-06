<!-- docs/architecture/er-diagram.md -->
# Entity-Relationship Diagram

```mermaid
erDiagram
    CUSTOMER ||--o{ VERIFICATION_REQUEST : "has"
    CUSTOMER ||--o{ DOCUMENT : "uploads"
    CUSTOMER ||--o{ AML_SCREENING_RESULT : "screened for"
    CUSTOMER ||--o{ AUDIT_EVENT : "generates"
    CUSTOMER ||--o{ DATA_ERASURE_REQUEST : "requests"
    VERIFICATION_REQUEST ||--o{ VERIFICATION_STEP : "consists of"
    AML_SCREENING_RESULT ||--o{ AML_MATCH_DETAIL : "produces"

    CUSTOMER {
        uuid customer_id PK
        string external_id UK
        bytea full_name_encrypted
        bytea date_of_birth_encrypted
        enum kyc_tier
        enum kyc_status
        int risk_score
        jsonb risk_factors
        varchar ckyc_kin
        timestamp last_verified_at
        timestamp next_verification_due
    }

    VERIFICATION_REQUEST {
        uuid request_id PK
        uuid customer_id FK
        enum tier
        varchar workflow_config_version
        varchar current_step
        enum status
        timestamp expires_at
        uuid retry_of FK
    }

    VERIFICATION_STEP {
        uuid step_id PK
        uuid request_id FK
        enum vendor_type
        int step_order
        enum status
        bytea input_payload_encrypted
        bytea output_payload_encrypted
        int retry_count
    }

    DOCUMENT {
        uuid document_id PK
        uuid customer_id FK
        enum document_type
        varchar storage_path
        bytea encryption_dek_encrypted
        bytea encryption_iv
        bytea encryption_auth_tag
        varchar encryption_kek_version
        varchar hash_sha256
        bigint file_size_bytes
        boolean is_active
    }

    AML_SCREENING_RESULT {
        uuid screening_id PK
        uuid customer_id FK
        enum screening_type
        int match_count
        int highest_risk_score
        enum disposition
        bytea disposition_justification_encrypted
        boolean ongoing_monitoring_active
    }

    AML_MATCH_DETAIL {
        uuid match_id PK
        uuid screening_id FK
        varchar matched_list
        varchar matched_name
        decimal match_confidence
        int risk_score
        enum disposition
    }

    AUDIT_EVENT {
        uuid event_id PK
        uuid customer_id FK "nullable — system-wide events"
        varchar event_type
        enum actor_type
        varchar actor_id
        uuid correlation_id
        bytea event_payload_encrypted
        varchar previous_event_hash
        varchar event_hash
        timestamp created_at "append-only, DB-trigger enforced"
    }

    DATA_ERASURE_REQUEST {
        uuid request_id PK
        uuid customer_id FK
        varchar requestor_id
        enum status
        jsonb legal_holds
        jsonb eligible_data_categories
        timestamp scheduled_completion_date
    }

    ENCRYPTION_KEY_METADATA {
        varchar key_id PK
        varchar kek_version
        enum status
        int document_count
    }
```

![er-diagram](./er-diagram.png)

![er-diagram](./er-diagram.png)

Note: `AUDIT_EVENT.previous_event_hash` forms a chain per `customer_id`, not a formal foreign key — it references another `AUDIT_EVENT.event_hash`, verified at the application layer via `PrismaAuditEventRepository.verifyChainIntegrity()`, not enforced as a DB constraint (a self-referential hash chain isn't expressible as a standard FK).
