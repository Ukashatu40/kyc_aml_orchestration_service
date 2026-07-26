// src/application/ports/encryption-key-metadata-repository.port.ts
export type KeyStatus = 'ACTIVE' | 'ROTATED' | 'REVOKED';

export interface EncryptionKeyMetadataRecord {
  keyId: string;
  kekVersion: string;
  createdAt: Date;
  rotatedAt: Date | null;
  status: KeyStatus;
  documentCount: number;
}

/**
 * Tracks KEK lifecycle metadata per Section's Database Schema Design —
 * distinct from LocalFileKms's own bookkeeping (which holds the actual
 * key material and exists purely so the KMS simulation works). This
 * table is the application's audit record of *when* each KEK version
 * was created/rotated and how many documents it protects, independent of
 * where the key material itself lives — the same separation a real cloud
 * KMS integration would have (the KMS holds keys; this table holds
 * metadata about them for compliance reporting).
 */
export interface EncryptionKeyMetadataRepositoryPort {
  recordKeyCreated(keyId: string, kekVersion: string, createdAt: Date): Promise<void>;
  recordKeyRotated(kekVersion: string, rotatedAt: Date): Promise<void>;
  incrementDocumentCount(kekVersion: string): Promise<void>;
  findByKekVersion(kekVersion: string): Promise<EncryptionKeyMetadataRecord | null>;
  findAll(): Promise<EncryptionKeyMetadataRecord[]>;
}
