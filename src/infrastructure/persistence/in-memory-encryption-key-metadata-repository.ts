// src/infrastructure/persistence/in-memory-encryption-key-metadata-repository.ts
import {
  EncryptionKeyMetadataRecord,
  EncryptionKeyMetadataRepositoryPort,
} from '../../application/ports/encryption-key-metadata-repository.port';

export class InMemoryEncryptionKeyMetadataRepository implements EncryptionKeyMetadataRepositoryPort {
  private readonly records = new Map<string, EncryptionKeyMetadataRecord>();

  recordKeyCreated(keyId: string, kekVersion: string, createdAt: Date): Promise<void> {
    this.records.set(kekVersion, {
      keyId,
      kekVersion,
      createdAt,
      rotatedAt: null,
      status: 'ACTIVE',
      documentCount: 0,
    });
    return Promise.resolve();
  }

  recordKeyRotated(kekVersion: string, rotatedAt: Date): Promise<void> {
    const record = this.records.get(kekVersion);
    if (record) {
      record.status = 'ROTATED';
      record.rotatedAt = rotatedAt;
    }
    return Promise.resolve();
  }

  incrementDocumentCount(kekVersion: string): Promise<void> {
    const record = this.records.get(kekVersion);
    if (record) record.documentCount += 1;
    return Promise.resolve();
  }

  findByKekVersion(kekVersion: string): Promise<EncryptionKeyMetadataRecord | null> {
    return Promise.resolve(this.records.get(kekVersion) ?? null);
  }

  findAll(): Promise<EncryptionKeyMetadataRecord[]> {
    return Promise.resolve(Array.from(this.records.values()));
  }
}
