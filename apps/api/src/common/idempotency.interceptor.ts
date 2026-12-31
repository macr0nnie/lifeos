import { CallHandler, ExecutionContext, Inject, Injectable, NestInterceptor } from '@nestjs/common';
import type { Response } from 'express';
import { and, eq } from 'drizzle-orm';
import { concatMap, from, map, of, switchMap, type Observable } from 'rxjs';
import { IDEMPOTENCY_HEADER, IdempotencyKey } from '@lifeos/shared';
import { schema, type Db } from '@lifeos/db';
import { isMobilePairCode, isMobileExchange, isMobileOps } from '../mobile/mobile-auth';
import { DB } from '../config';
import type { AuthedRequest } from '../auth/session.guard';

const WRITES = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

// A write with an Idempotency-Key runs once; a retry with the same key gets the first response back.
@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  constructor(@Inject(DB) private readonly db: Db) {}
  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    const res = ctx.switchToHttp().getResponse<Response>();
    // Pairing secrets must never be recorded in response storage. Native sync stores its own atomic receipt.
    if (req.path.toLowerCase().replace(/\/+$/, '').match(/^\/api\/v1\/auth\/(?:password|google)(?:\/|$)/)) return next.handle();
    if (isMobilePairCode(req.path) || isMobileExchange(req.path) || isMobileOps(req.path)) return next.handle();
    const raw = req.headers[IDEMPOTENCY_HEADER];
    const key = IdempotencyKey.safeParse(Array.isArray(raw) ? raw[0] : raw);
    if (!WRITES.has(req.method) || !req.user || !key.success) return next.handle();
    const userId = req.user.id, path = req.path;
    const where = and(eq(schema.idempotencyKeys.userId, userId), eq(schema.idempotencyKeys.key, key.data));
    return from(this.db.select().from(schema.idempotencyKeys).where(where).limit(1)).pipe(
      switchMap(([hit]) => {
        if (hit && hit.method === req.method && hit.path === path) {
          res.status(hit.status).setHeader('idempotent-replay', 'true');
          return of(hit.body);
        }
        // shortcut: two identical requests in flight at the same instant can both run; claim the key first (a 'pending' row) when the phone's offline queue arrives in Phase 2.
        return next.handle().pipe(
          concatMap((body) =>
            from(
              this.db.insert(schema.idempotencyKeys)
                .values({ userId, key: key.data, method: req.method, path, status: res.statusCode, body: body ?? null })
                .onConflictDoNothing(),
            ).pipe(map(() => body)),
          ),
        );
      }),
    );
  }
}
