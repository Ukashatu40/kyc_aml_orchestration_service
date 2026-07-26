// src/infrastructure/persistence/prisma-encryption-key-metadata.repository.ts
import {
  EncryptionKeyMetadataRecord,
  EncryptionKeyMetadataRepositoryPort,
  KeyStatus,
} from '../../application/ports/encryption-key-metadata-repository.port';
import { PrismaService } from './prisma.service';
import type {
  EncryptionKeyMetadata as PrismaRow,
  KeyStatus as PrismaKeyStatus,
} from '@prisma/client';

export class PrismaEncryptionKeyMetadataRepository implements EncryptionKeyMetadataRepositoryPort {
  constructor(private readonly prisma: PrismaService) {}

  async recordKeyCreated(keyId: string, kekVersion: string, createdAt: Date): Promise<void> {
    await this.prisma.encryptionKeyMetadata.upsert({
      where: { keyId },
      create: { keyId, kekVersion, createdAt, status: 'ACTIVE', documentCount: 0 },
      update: {},
    });
  }

  async recordKeyRotated(kekVersion: string, rotatedAt: Date): Promise<void> {
    await this.prisma.encryptionKeyMetadata.updateMany({
      where: { kekVersion },
      data: { status: 'ROTATED', rotatedAt },
    });
  }

  async incrementDocumentCount(kekVersion: string): Promise<void> {
    await this.prisma.encryptionKeyMetadata.updateMany({
      where: { kekVersion },
      data: { documentCount: { increment: 1 } },
    });
  }

  async findByKekVersion(kekVersion: string): Promise<EncryptionKeyMetadataRecord | null> {
    const row = await this.prisma.encryptionKeyMetadata.findFirst({ where: { kekVersion } });
    return row ? this.toDomain(row) : null;
  }

  async findAll(): Promise<EncryptionKeyMetadataRecord[]> {
    const rows = await this.prisma.encryptionKeyMetadata.findMany();
    return rows.map((r) => this.toDomain(r));
  }

  private toDomain(row: PrismaRow): EncryptionKeyMetadataRecord {
    return {
      keyId: row.keyId,
      kekVersion: row.kekVersion,
      createdAt: row.createdAt,
      rotatedAt: row.rotatedAt,
      status: row.status as unknown as KeyStatus,
      documentCount: row.documentCount,
    };
  }
}
