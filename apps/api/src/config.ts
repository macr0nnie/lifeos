import { z } from 'zod';

const Env = z.object({
  DATABASE_URL: z.string().min(1),
  WEB_ORIGIN: z.url(),
  RP_ID: z.string().min(1),
  RP_NAME: z.string().default('LifeOS'),
  PORT: z.coerce.number().default(4000),
  SESSION_TTL_DAYS: z.coerce.number().int().positive().default(30),
  UPLOAD_DIR: z.string().min(1).default('./data/uploads'),
  // The vault folder on the owner's PC (gives the vault its name), and where it is mounted if that differs.
  OBSIDIAN_VAULT_PATH: z.string().default(''),
  VAULT_DIR: z.string().default(''),
  PRICE_CHECKS: z.enum(['on', 'off']).default('on'),
  // 32 random bytes, base64 (openssl rand -base64 32). Without it, connections can't be added.
  CONNECTIONS_KEY: z.string().optional().transform((k) => k || undefined).refine((k) => !k || Buffer.from(k, 'base64').length === 32, 'CONNECTIONS_KEY must be 32 bytes, base64'),
  // TMDB's free "API Read Access Token". Without it, search covers anime and manga only.
  TMDB_TOKEN: z.string().trim().default(''),
  CONNECTION_SYNC: z.enum(['on', 'off']).default('on'),
});
export type Config = z.infer<typeof Env> & { secureCookies: boolean };

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const c = Env.parse(env);
  return { ...c, secureCookies: c.WEB_ORIGIN.startsWith('https://') };
}

export const CONFIG = Symbol('CONFIG');
export const DB = Symbol('DB');
