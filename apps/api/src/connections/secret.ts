import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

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
