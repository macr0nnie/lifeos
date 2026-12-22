import { z } from 'zod';

const Env = z.object({
  DATABASE_URL: z.string().min(1),
  WEB_ORIGIN: z.url(),
  RP_ID: z.string().min(1),
  RP_NAME: z.string().default('LifeOS'),
  PORT: z.coerce.number().default(4000),
  SESSION_TTL_DAYS: z.coerce.number().int().positive().default(30),
  UPLOAD_DIR: z.string().min(1).default('./data/uploads'),
  PRICE_CHECKS: z.enum(['on', 'off']).default('on'),
});
export type Config = z.infer<typeof Env> & { secureCookies: boolean };

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const c = Env.parse(env);
  return { ...c, secureCookies: c.WEB_ORIGIN.startsWith('https://') };
}

export const CONFIG = Symbol('CONFIG');
export const DB = Symbol('DB');
