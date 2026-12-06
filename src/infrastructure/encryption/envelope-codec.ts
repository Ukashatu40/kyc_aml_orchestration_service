// src/infrastructure/encryption/envelope-codec.ts
import { EncryptionService, EnvelopeEncryptedDocument } from './encryption.service';

interface SerialisedEnvelope {
  ciphertext: string;
  iv: string;
  authTag: string;
  encryptedDek: string;
  kekVersion: string;
}

/**
 * Packs an envelope-encrypted value into the single BYTEA column the schema
 * gives each encrypted field, and back. Same wire format the audit
 * repository uses for event payloads, so one decoder reads both.
 */
export async function encryptText(service: EncryptionService, plaintext: string): Promise<Buffer> {
  const envelope = await service.encryptDocument(Buffer.from(plaintext, 'utf-8'));
  const serialised: SerialisedEnvelope = {
    ciphertext: envelope.ciphertext.toString('base64'),
    iv: envelope.iv.toString('base64'),
    authTag: envelope.authTag.toString('base64'),
    encryptedDek: envelope.encryptedDek.toString('base64'),
    kekVersion: envelope.kekVersion,
  };
  return Buffer.from(JSON.stringify(serialised));
}

export async function decryptText(service: EncryptionService, stored: Uint8Array): Promise<string> {
  const parsed = JSON.parse(Buffer.from(stored).toString('utf-8')) as SerialisedEnvelope;
  const envelope: EnvelopeEncryptedDocument = {
    ciphertext: Buffer.from(parsed.ciphertext, 'base64'),
    iv: Buffer.from(parsed.iv, 'base64'),
    authTag: Buffer.from(parsed.authTag, 'base64'),
    encryptedDek: Buffer.from(parsed.encryptedDek, 'base64'),
    kekVersion: parsed.kekVersion,
  };
  return (await service.decryptDocument(envelope)).toString('utf-8');
}
