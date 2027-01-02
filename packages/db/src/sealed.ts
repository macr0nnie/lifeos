import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { customType } from 'drizzle-orm/pg-core';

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

let dataKey: string | undefined;
/** Sets the key for everything in the sealed columns below. Call it before the first query. */
export const useDataKey = (key: string) => { dataKey = key; };
const key = () => { if (!dataKey) throw new Error('The data key is not set'); return dataKey; };

/** How every sealed value starts. A value without it was saved before LifeOS encrypted, and is read as it is. */
export const SEALED = 'enc.v1.';
const isSealed = (v: unknown): v is string => typeof v === 'string' && v.startsWith(SEALED);
const seal = (plain: string) => `enc.${sealSecret(key(), plain)}`;
const open = (v: string) => (isSealed(v) ? openSecret(key(), v.slice(4)) : v);

// Uploaded files: a mark, then iv | tag | ciphertext. A file without the mark was saved before LifeOS encrypted.
const FILE_MARK = Buffer.from('LifeOS sealed 1\n');
export const isSealedFile = (bytes: Buffer) => bytes.subarray(0, FILE_MARK.length).equals(FILE_MARK);
export function sealFile(bytes: Buffer) {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', Buffer.from(key(), 'base64'), iv);
  const body = Buffer.concat([c.update(bytes), c.final()]);
  return Buffer.concat([FILE_MARK, iv, c.getAuthTag(), body]);
}
export function openFile(bytes: Buffer) {
  if (!isSealedFile(bytes)) return bytes;
  const raw = bytes.subarray(FILE_MARK.length);
  const d = createDecipheriv('aes-256-gcm', Buffer.from(key(), 'base64'), raw.subarray(0, 12));
  d.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([d.update(raw.subarray(28)), d.final()]);
}

// Columns that are encrypted on the way in and decrypted on the way out. The same text is stored differently each time, so the database can't
// compare, sort, add up or keep them unique: load the rows and do that in JavaScript.
export const sealedText = customType<{ data: string; driverData: string }>({ dataType: () => 'text', toDriver: seal, fromDriver: open });
export const sealedNumber = customType<{ data: number; driverData: string }>({ dataType: () => 'text', toDriver: (n) => seal(String(n)), fromDriver: (v) => Number(open(v)) });
export const sealedJson = customType<{ data: unknown; driverData: unknown }>({
  dataType: () => 'jsonb', toDriver: (v) => JSON.stringify(seal(JSON.stringify(v))), fromDriver: (v) => (isSealed(v) ? JSON.parse(open(v)) : v),
});
export const sealedList = customType<{ data: string[]; driverData: string[] }>({
  dataType: () => 'text[]', toDriver: (v) => (v.length ? [seal(JSON.stringify(v))] : []), fromDriver: (v) => (isSealed(v[0]) ? JSON.parse(open(v[0])) : v),
});
