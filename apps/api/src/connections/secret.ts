import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

// The key LifeOS made for itself, or a new one. An unreadable key is an error, never replaced: saved connections depend on it.
export async function ownKey(dir: string) {
  const file = join(dir, 'connections.key');
  await mkdir(dir, { recursive: true });
  await writeFile(file, randomBytes(32).toString('base64'), { flag: 'wx', mode: 0o600 }).catch((e: NodeJS.ErrnoException) => { if (e.code !== 'EEXIST') throw e; });
  const key = (await readFile(file, 'utf8')).trim();
  if (Buffer.from(key, 'base64').length !== 32) throw new Error(`${file} is damaged. Restore it from a copy, or delete it and connect your services again.`);
  return key;
}

// AES-256-GCM: "v1." + base64(iv | tag | ciphertext). A wrong key or a changed byte fails to decrypt.
export function sealSecret(key: string, plain: string) {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', Buffer.from(key, 'base64'), iv);
  const body = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return `v1.${Buffer.concat([iv, c.getAuthTag(), body]).toString('base64')}`;
}

export function openSecret(key: string, sealed: string) {
  const raw = Buffer.from(sealed.replace(/^v1\./, ''), 'base64');
  const d = createDecipheriv('aes-256-gcm', Buffer.from(key, 'base64'), raw.subarray(0, 12));
  d.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString('utf8');
}
