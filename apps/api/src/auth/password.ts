import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

// Passwords saved with these settings only open with these settings.
const KEY_BYTES = 64;
const PARAMS = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const derive = (password: string, salt: Buffer): Promise<Buffer> =>
  new Promise((resolve, reject) => scrypt(password, salt, KEY_BYTES, PARAMS, (err, key) => (err ? reject(err) : resolve(key))));

export async function sealPassword(password: string) {
  const salt = randomBytes(32);
  return { salt, digest: await derive(password, salt) };
}

/** Without a saved password it does the same work, so the time it takes doesn't tell whether a username exists. */
export async function passwordMatches(password: string, saved: { salt: Buffer; digest: Buffer } | undefined): Promise<boolean> {
  const digest = await derive(password, saved?.salt ?? Buffer.alloc(32));
  return !!saved && saved.digest.length === KEY_BYTES && timingSafeEqual(digest, saved.digest);
}
