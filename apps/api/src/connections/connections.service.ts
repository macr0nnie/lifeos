import { BadRequestException, Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { and, eq, lte, or, isNull } from 'drizzle-orm';
import { schema, type Db } from '@lifeos/db';
import { BookOrbitReading, type Connection } from '@lifeos/shared';
import { CONFIG, DB, type Config } from '../config';
import { openSecret, sealSecret } from './secret';

const { connections: cn } = schema;
const HOUR = 3_600_000;
const EVERY = 6 * HOUR;
type Row = typeof cn.$inferSelect;
export const publicConnection = (r: Row): Connection => ({ provider: r.provider, status: r.status, url: r.url, lastSyncAt: r.lastSyncAt?.toISOString() ?? null, lastError: r.lastError });

// Scheduled every 6 hours plus "Sync now"; failures back off to 12, 24 and 48 hours.
@Injectable()
export class ConnectionsService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('Connections');
  private timer: NodeJS.Timeout | null = null;
  fetcher: typeof fetch = (...a) => fetch(...a); // tests swap in recorded responses

  constructor(@Inject(DB) private readonly db: Db, @Inject(CONFIG) private readonly cfg: Config) {}

  onModuleInit() {
    if (this.cfg.CONNECTION_SYNC === 'on') this.timer = setInterval(() => void this.tick().catch((e) => this.log.error(e)), 10 * 60_000);
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async tick() {
    const due = await this.db.select().from(cn).where(or(isNull(cn.nextSyncAt), lte(cn.nextSyncAt, new Date())));
    for (const row of due) await this.sync(row).catch((e) => this.log.warn(`sync failed: ${e}`));
  }

  private key() {
    if (!this.cfg.CONNECTIONS_KEY) throw new BadRequestException({ code: 'bad_request', message: 'Set CONNECTIONS_KEY in infra/.env first (see the README)' });
    return this.cfg.CONNECTIONS_KEY;
  }

  async connect(userId: string, provider: Row['provider'], url: string, secret: string) {
    const values = { url, secret: sealSecret(this.key(), secret), scopes: ['read'], status: 'connected' as const, lastError: null, failures: 0, nextSyncAt: null };
    const [row] = await this.db.insert(cn).values({ userId, provider, ...values }).onConflictDoUpdate({ target: [cn.userId, cn.provider], set: { ...values, data: null } }).returning();
    return this.sync(row!);
  }

  async sync(row: Row) {
    let patch: Partial<Row>;
    try {
      const data = await this.readBookOrbit(row.url!, openSecret(this.key(), row.secret));
      patch = { data, status: 'connected', lastSyncAt: new Date(), lastError: null, failures: 0, nextSyncAt: new Date(Date.now() + EVERY) };
    } catch (e) {
      const failures = row.failures + 1;
      patch = { status: 'error', lastError: e instanceof Error ? e.message : String(e), failures, nextSyncAt: new Date(Date.now() + EVERY * 2 ** Math.min(failures - 1, 3)) };
    }
    const [out] = await this.db.update(cn).set(patch).where(and(eq(cn.id, row.id), eq(cn.userId, row.userId))).returning();
    return out!;
  }

  // The owner's own server, often on the LAN or Tailscale, so private addresses are allowed (unlike price checks). No redirects, so the key goes nowhere else.
  private async readBookOrbit(base: string, apiKey: string) {
    let res: Response;
    try {
      res = await this.fetcher(`${base}/api/v1/dashboard/widgets/currently-reading`, { headers: { authorization: `Bearer ${apiKey}`, accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(10_000) });
    } catch {
      throw new Error(`Could not reach BookOrbit at ${base}`);
    }
    if (res.status === 401 || res.status === 403) throw new Error('BookOrbit refused the API key. It may have expired or been revoked; make a new one with Read access.');
    if (!res.ok) throw new Error(`BookOrbit answered ${res.status}`);
    const text = await res.text();
    if (text.length > 2_000_000) throw new Error('BookOrbit sent too much data');
    let parsed;
    try { parsed = BookOrbitReading.safeParse(JSON.parse(text)); } catch { parsed = null; }
    if (!parsed?.success) throw new Error('BookOrbit sent a reply LifeOS does not understand (has its API changed?)');
    return parsed.data;
  }
}
