// src/infrastructure/encryption/local-file-kms.ts
import { randomBytes, createCipheriv, createDecipheriv } from 'crypto';
import { readFileSync, existsSync, writeFileSync, renameSync, mkdirSync } from 'fs';
import { dirname } from 'path';
import { KmsPort, WrappedKey } from '../../application/ports/kms.port';

/**
 * File-backed KMS simulation for local development and this project's
 * scope, matching the interface a real KMS would expose (Section A3.6:
 * "the KMS can be a local key store with the same interface as a real
 * KMS"). Supports multiple KEK versions so rotation can be exercised —
 * wrapDek always uses the current version; unwrapDek looks up whichever
 * version the caller specifies, so previously-wrapped DEKs remain
 * decryptable after rotation (ADR-003's "rotation re-wraps DEKs, not
 * documents" guarantee).
 *
 * NOT FOR PRODUCTION — a real deployment replaces this with an adapter
 * hitting AWS KMS/GCP Cloud KMS/Vault where the KEK material never touches
 * application disk at all. Flagging explicitly per the AI-usage disclosure
 * requirement (Section E5, Rule 4) and so this isn't mistaken for a
 * hardened implementation during review.
 */
export class LocalFileKms implements KmsPort {
  private readonly keksByVersion = new Map<string, Buffer>();
  private currentVersion: string;

  /**
   * `seedKeystoreJson` (from KMS_KEYSTORE_JSON) lets a host without a persistent disk keep the
   * same keys across restarts: when the keystore file is absent it is written from this value
   * first, instead of being generated. Without it, a free-tier container that restarts from a
   * fresh image would mint new keys and every record sealed earlier would become unreadable.
   */
  constructor(
    private readonly keyStorePath: string,
    seedKeystoreJson?: string,
  ) {
    if (seedKeystoreJson && !existsSync(keyStorePath)) {
      this.writeSeed(seedKeystoreJson);
    }
    this.currentVersion = this.loadOrCreateKeyStore();
  }

  private writeSeed(json: string): void {
    let parsed: { currentVersion?: unknown; keks?: unknown };
    try {
      parsed = JSON.parse(json) as { currentVersion?: unknown; keks?: unknown };
    } catch {
      throw new Error('KMS_KEYSTORE_JSON is set but is not valid JSON');
    }
    if (typeof parsed.currentVersion !== 'string' || !Array.isArray(parsed.keks)) {
      throw new Error('KMS_KEYSTORE_JSON must have "currentVersion" and a "keks" array');
    }
    const dir = dirname(this.keyStorePath);
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    writeFileSync(this.keyStorePath, json, { mode: 0o600 });
  }

  wrapDek(plaintextDek: Buffer): Promise<WrappedKey> {
    const kek = this.requireKek(this.currentVersion);
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', kek, iv);
    const encrypted = Buffer.concat([cipher.update(plaintextDek), cipher.final()]);
    const authTag = cipher.getAuthTag();
    // Store iv + authTag alongside ciphertext so unwrapDek is self-contained
    // given just (encryptedDek, kekVersion) — matches the port's signature.
    const encryptedDek = Buffer.concat([iv, authTag, encrypted]);
    return Promise.resolve({ encryptedDek, kekVersion: this.currentVersion });
  }

  unwrapDek(encryptedDek: Buffer, kekVersion: string): Promise<Buffer> {
    const kek = this.requireKek(kekVersion);
    const iv = encryptedDek.subarray(0, 12);
    const authTag = encryptedDek.subarray(12, 28);
    const ciphertext = encryptedDek.subarray(28);
    const decipher = createDecipheriv('aes-256-gcm', kek, iv);
    decipher.setAuthTag(authTag);
    const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return Promise.resolve(plaintext);
  }

  getCurrentKekVersion(): string {
    return this.currentVersion;
  }

  /** Generates a new KEK version and makes it current. Existing wrapped DEKs under old versions remain decryptable — nothing is re-encrypted here (that's the optional background re-wrapping job per ADR-003). */
  rotateKek(): string {
    const newVersion = `v${this.keksByVersion.size + 1}`;
    this.keksByVersion.set(newVersion, randomBytes(32));
    this.currentVersion = newVersion;
    this.persist();
    return newVersion;
  }

  private requireKek(version: string): Buffer {
    const kek = this.keksByVersion.get(version);
    if (!kek) {
      throw new Error(`No KEK found for version "${version}" — cannot wrap/unwrap`);
    }
    return kek;
  }

  private loadOrCreateKeyStore(): string {
    if (existsSync(this.keyStorePath)) {
      let raw: { currentVersion?: string; keks?: Array<{ version: string; keyBase64: string }> };
      try {
        raw = JSON.parse(readFileSync(this.keyStorePath, 'utf-8')) as {
          currentVersion?: string;
          keks?: Array<{ version: string; keyBase64: string }>;
        };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        throw new Error(
          `Keystore file at ${this.keyStorePath} exists but is not valid JSON. ` +
            `Delete it to force regeneration (dev only — never do this against a real KEK in production). Original error: ${message}`,
        );
      }
      if (!raw.currentVersion || !Array.isArray(raw.keks) || raw.keks.length === 0) {
        if (process.env.NODE_ENV === 'production') {
          // In production a corrupt KEK file is a serious incident, not
          // something to silently regenerate — that would mean every
          // document encrypted under the old key becomes permanently
          // undecryptable. Fail loudly and require deliberate operator
          // intervention.
          throw new Error(
            `Keystore file at ${this.keyStorePath} is missing "currentVersion" or "keks" — malformed or from an incompatible version. ` +
              `This is a production KEK file; do NOT delete it without understanding the impact on already-encrypted documents. ` +
              `Escalate per the runbook's key management procedures.`,
          );
        }
        // Dev/test only: a corrupt local KMS simulation file has zero real
        // consequence (nothing production-sensitive was ever encrypted
        // under it), so self-heal by regenerating rather than requiring a
        // manual `rm` before every script/test run that boots the app.
        console.warn(
          `[LocalFileKms] Keystore file at ${this.keyStorePath} was malformed — regenerating (dev/test only, safe).`,
        );
        return this.regenerateKeyStore();
      }
      for (const entry of raw.keks) {
        this.keksByVersion.set(entry.version, Buffer.from(entry.keyBase64, 'base64'));
      }
      return raw.currentVersion;
    }
    return this.regenerateKeyStore();
  }

  private persist(): void {
    const dir = dirname(this.keyStorePath);
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    const serialisable = {
      currentVersion: this.currentVersion,
      keks: Array.from(this.keksByVersion.entries()).map(([version, key]) => ({
        version,
        keyBase64: key.toString('base64'),
      })),
    };
    // Atomic write: write to a temp file, then rename over the real path.
    // A process killed mid-write leaves only the temp file corrupted, never
    // the file this loader actually reads — eliminating the "must manually
    // delete a half-written keystore before the next run" failure mode.
    const tempPath = `${this.keyStorePath}.tmp-${process.pid}`;
    writeFileSync(tempPath, JSON.stringify(serialisable, null, 2), { mode: 0o600 });
    renameSync(tempPath, this.keyStorePath);
  }

  private regenerateKeyStore(): string {
    this.keksByVersion.clear();
    const version = 'v1';
    this.keksByVersion.set(version, randomBytes(32));
    // Must be set before persist(): persist() serialises it, and a file written
    // without currentVersion reads as malformed on the next boot and is
    // regenerated, silently changing the key every restart.
    this.currentVersion = version;
    this.persist();
    return version;
  }
}
