import { mkdtempSync, readFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { randomBytes } from 'crypto';
import { describe, it, expect, afterEach } from '@jest/globals';
import { LocalFileKms } from './local-file-kms';

describe('LocalFileKms keystore persistence', () => {
  let dir: string;
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('keeps the same key across restarts, so data sealed before a restart can still be opened', async () => {
    dir = mkdtempSync(join(tmpdir(), 'kms-'));
    const path = join(dir, 'kek.key');
    const dek = randomBytes(32);

    const wrapped = await new LocalFileKms(path).wrapDek(dek);
    // A second instance on the same file models a process restart.
    const reopened = await new LocalFileKms(path).unwrapDek(
      wrapped.encryptedDek,
      wrapped.kekVersion,
    );

    expect(reopened.equals(dek)).toBe(true);
  });

  it('restores the keystore from KMS_KEYSTORE_JSON when the file is gone, as on a fresh container', async () => {
    dir = mkdtempSync(join(tmpdir(), 'kms-'));
    const first = join(dir, 'first.key');
    const dek = randomBytes(32);
    const wrapped = await new LocalFileKms(first).wrapDek(dek);
    const keystoreJson = readFileSync(first, 'utf-8');

    // A new container: no keystore file on disk, only the secret.
    const fresh = new LocalFileKms(join(dir, 'fresh', 'kek.key'), keystoreJson);
    const opened = await fresh.unwrapDek(wrapped.encryptedDek, wrapped.kekVersion);

    expect(opened.equals(dek)).toBe(true);
  });
});
