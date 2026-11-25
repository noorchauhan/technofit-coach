/**
 * Encryption for secrets kept in the database (API keys entered in Admin › AI settings).
 * AES-256-GCM. The key comes from SETTINGS_SECRET if set, otherwise from a random 32-byte file
 * (apps/api/data/secret.key, created on first use, owner-only permissions). Keep that file out of
 * backups that travel with the database: someone who has both can read the stored API keys.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export function loadSecretKey(settingsSecret: string | undefined, keyFile: string): Buffer {
  if (settingsSecret && settingsSecret.length >= 16) return createHash('sha256').update(settingsSecret).digest();
  if (existsSync(keyFile)) {
    const k = Buffer.from(readFileSync(keyFile, 'utf8').trim(), 'base64');
    if (k.length === 32) return k;
    throw new Error(`${keyFile} is not a valid 32-byte key`);
  }
  mkdirSync(dirname(keyFile), { recursive: true });
  const k = randomBytes(32);
  writeFileSync(keyFile, k.toString('base64'), { mode: 0o600 });
  try {
    chmodSync(keyFile, 0o600);
  } catch {
    /* Windows ignores POSIX modes */
  }
  return k;
}

export function encryptSecret(key: Buffer, plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return ['v1', iv.toString('base64'), c.getAuthTag().toString('base64'), ct.toString('base64')].join('.');
}

export function decryptSecret(key: Buffer, sealed: string): string {
  const [v, iv, tag, ct] = sealed.split('.');
  if (v !== 'v1' || !iv || !tag || !ct) throw new Error('Unknown secret format');
  const d = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64'));
  d.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([d.update(Buffer.from(ct, 'base64')), d.final()]).toString('utf8');
}
