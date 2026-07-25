<!-- docs/adr/ADR-003-envelope-encryption.md -->
# ADR-003: Envelope Encryption over Single-Key Encryption

## Context

Customer identity documents contain PII that must be encrypted at rest. Options: (a) a single symmetric key encrypting all documents, or (b) envelope encryption — a unique Data Encryption Key (DEK) per document, itself encrypted ("wrapped") by a Key Encryption Key (KEK) held in a KMS.

## Decision

Envelope encryption via `EncryptionService` + `KmsPort`, per Section A3.6. AES-256-GCM for document encryption; a KMS-managed KEK wraps each document's DEK. For this project's scope, `LocalFileKms` simulates the KMS boundary locally (with the exact same interface a real cloud KMS adapter would implement), rather than integrating an actual AWS KMS/GCP Cloud KMS account.

## Consequences

**Positive:** Key rotation re-wraps DEKs, not documents — `encryption.service.spec.ts` proves directly that a document encrypted before a KEK rotation remains decryptable after rotation without re-encrypting its bytes. GCM's authentication tag gives tamper detection for free: three separate tests confirm ciphertext tampering, auth-tag tampering, and wrong-key decryption all fail loudly rather than silently returning corrupted plaintext. The `KmsPort` boundary means swapping `LocalFileKms` for a real cloud KMS adapter requires zero changes to `EncryptionService` or `DocumentStorageService`.

**Negative:** `LocalFileKms` is explicitly NOT production-grade — the KEK material lives on local disk (`secrets/local-kek.key`), not in a hardware security module or managed KMS with access auditing. This is documented inline in the class itself and in the README's Known Limitations, not silently presented as production-ready.

## Alternatives Considered

**Single shared key:** Simpler, but a single key compromise exposes every document ever encrypted, and rotation requires re-encrypting the entire document corpus atomically — operationally much harder than re-wrapping small DEKs. Rejected per the spec's explicit "Single Encryption Key for All Documents" anti-pattern (p.37).