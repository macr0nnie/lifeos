import { z } from 'zod';
import { InviteKey } from '@lifeos/shared';

const Env = z.object({
  DATABASE_URL: z.string().min(1),
  GOOGLE_LOGIN_CLIENT_ID: z.string().optional().transform(v=>v||undefined),
  GOOGLE_LOGIN_CLIENT_SECRET: z.string().optional().transform(v=>v||undefined),
  DEPLOYMENT_MODE: z.enum(['self-hosted', 'hosted']).default('self-hosted'),
  WEB_ORIGIN: z.url(),
  RP_ID: z.string().min(1),
  RP_NAME: z.string().default('LifeOS'),
  HOST: z.string().default('0.0.0.0'),
  PORT: z.coerce.number().default(4000),
  SESSION_TTL_DAYS: z.coerce.number().int().positive().default(30),
  UPLOAD_DIR: z.string().min(1).default('./data/uploads'),
  // The vault folder on the owner's PC (gives the vault its name), and where it is mounted if that differs.
  OBSIDIAN_VAULT_PATH: z.string().default(''),
  VAULT_DIR: z.string().default(''),
  // A folder on the owner's PC with one subfolder per project (e.g. in a mirrored Google Drive), and where it is mounted if that differs.
  PROJECT_FILES_PATH: z.string().default(''),
  PROJECT_FILES_DIR: z.string().default(''),
  PRICE_CHECKS: z.enum(['on', 'off']).default('on'),
  // Encrypts saved connection keys: 32 random bytes, base64. Left empty, one is made on first start and kept in SECRETS_DIR.
  CONNECTIONS_KEY: z.string().optional().transform((k) => k || undefined).refine((k) => !k || Buffer.from(k, 'base64').length === 32, 'CONNECTIONS_KEY must be 32 bytes, base64'),
  SECRETS_DIR: z.string().min(1).default('./data/secrets'),
  // Where the backup container notes its last success. Empty = this copy makes no backups (dev, tests).
  BACKUP_STATUS_DIR: z.string().default(''),
  // A copy anyone can reach: the first account, which becomes the owner, needs this key.
  SETUP_KEY: z.string().optional().transform((k) => k || undefined).pipe(InviteKey.optional()),
  // How many proxies of our own stand in front, so request limits count each visitor apart. 0 = trust no forwarded address.
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
  CONNECTION_SYNC: z.enum(['on', 'off']).default('on'),
  // Hosted members use the administrator's app setup; leave off for private installations.
  MANAGED_CONNECTIONS: z.enum(['on', 'off']).default('off'),
  HOSTED_GOOGLE_HEALTH_VERIFIED: z.enum(['on', 'off']).default('off'),
});
export type Config = z.infer<typeof Env> & { secureCookies: boolean };

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const c = Env.parse(env);
  const secureCookies = c.WEB_ORIGIN.startsWith('https://');
  if (!!c.GOOGLE_LOGIN_CLIENT_ID !== !!c.GOOGLE_LOGIN_CLIENT_SECRET || (c.GOOGLE_LOGIN_CLIENT_ID && (!secureCookies || c.DEPLOYMENT_MODE !== 'hosted' || new URL(c.WEB_ORIGIN).origin !== c.WEB_ORIGIN))) throw new Error('Google login requires both dedicated client settings on a hosted HTTPS origin');
  if (c.DEPLOYMENT_MODE === 'hosted') {
    if (!secureCookies || !c.SETUP_KEY) throw new Error('Hosted LifeOS requires an HTTPS origin and a SETUP_KEY');
    // Do not expose the host's local files, even if a mounted path was accidentally configured.
    return { ...c, secureCookies, MANAGED_CONNECTIONS: 'on', OBSIDIAN_VAULT_PATH: '', VAULT_DIR: '', PROJECT_FILES_PATH: '', PROJECT_FILES_DIR: '' };
  }
  return { ...c, secureCookies };
}

export const CONFIG = Symbol('CONFIG');
export const DB = Symbol('DB');
