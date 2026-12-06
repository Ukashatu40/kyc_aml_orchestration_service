// src/domain/entities/document.entity.spec.ts
import { Document, DocumentProps } from './document.entity';
import { DocumentType } from '../value-objects/document-type.enum';
import { describe, it, expect } from '@jest/globals';

const validHash = 'a'.repeat(64);

const baseProps = () => ({
  documentId: 'doc-001',
  customerId: 'cust-001',
  documentType: DocumentType.AADHAAR,
  storagePath: '/dev/cust-001/AADHAAR/doc-001.enc',
  encryption: {
    encryptionDekEncrypted: Buffer.from('encrypted-dek'),
    encryptionIv: Buffer.from('iv'),
    encryptionAuthTag: Buffer.from('auth-tag'),
    encryptionKekVersion: 'kek-v1',
  },
  hashSha256: validHash,
  fileSizeBytes: 1024,
  mimeType: 'image/jpeg',
  uploadedBy: 'system',
});

const fullProps = (overrides: Partial<DocumentProps> = {}): DocumentProps => ({
  ...baseProps(),
  uploadedAt: new Date('2026-01-01T00:00:00.000Z'),
  isActive: true,
  expiresAt: null,
  ...overrides,
});

describe('Document entity', () => {
  it('creates a valid, active document', () => {
    const document = Document.create(baseProps());
    expect(document.documentId).toBe('doc-001');
    expect(document.documentType).toBe(DocumentType.AADHAAR);
    expect(document.isActive).toBe(true);
  });

  it('rejects a zero fileSizeBytes', () => {
    expect(() => Document.create({ ...baseProps(), fileSizeBytes: 0 })).toThrow(
      'Document.fileSizeBytes must be positive',
    );
  });

  it('rejects a negative fileSizeBytes', () => {
    expect(() => Document.create({ ...baseProps(), fileSizeBytes: -1 })).toThrow(
      'Document.fileSizeBytes must be positive',
    );
  });

  it('rejects a hashSha256 of the wrong length', () => {
    expect(() => Document.create({ ...baseProps(), hashSha256: 'a'.repeat(63) })).toThrow(
      'Document.hashSha256 must be a valid 64-character hex SHA-256 digest',
    );
  });

  it('rejects a hashSha256 containing non-hex characters', () => {
    expect(() => Document.create({ ...baseProps(), hashSha256: 'z'.repeat(64) })).toThrow(
      'Document.hashSha256 must be a valid 64-character hex SHA-256 digest',
    );
  });

  it('accepts an uppercase-hex hashSha256', () => {
    expect(() => Document.create({ ...baseProps(), hashSha256: 'A'.repeat(64) })).not.toThrow();
  });

  it('reconstitutes from persisted props', () => {
    const document = Document.reconstitute(fullProps({ isActive: false }));
    expect(document.documentId).toBe('doc-001');
    expect(document.isActive).toBe(false);
  });

  it('deactivates an active document', () => {
    const document = Document.create(baseProps());
    document.deactivate();
    expect(document.isActive).toBe(false);
  });

  it('toProps returns a snapshot copy, not a live reference', () => {
    const document = Document.create(baseProps());
    const before = document.toProps();
    document.deactivate();
    expect(before.isActive).toBe(true);
    expect(document.toProps().isActive).toBe(false);
  });
});
