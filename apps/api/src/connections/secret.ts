import { randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export { openSecret, sealSecret } from '@lifeos/db';

// A key LifeOS made for itself, or a new one. An unreadable key is an error, never replaced: what was saved depends on it.
// `connections.key` is for the keys of connected services, `data.key` for everything people save.
export async function ownKey(dir: string, name: 'connections.key' | 'data.key' = 'connections.key') {
  const file = join(dir, name);
  await mkdir(dir, { recursive: true });
  await writeFile(file, randomBytes(32).toString('base64'), { flag: 'wx', mode: 0o600 }).catch((e: NodeJS.ErrnoException) => { if (e.code !== 'EEXIST') throw e; });
  const key = (await readFile(file, 'utf8')).trim();
  if (Buffer.from(key, 'base64').length !== 32) throw new Error(`${file} is damaged. Restore it from a copy${name === 'data.key' ? '' : ', or delete it and connect your services again'}.`);
  return key;
}
