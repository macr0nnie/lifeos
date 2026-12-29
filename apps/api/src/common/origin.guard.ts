import { CanActivate, ExecutionContext, ForbiddenException, Inject, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { isMobileExchange, isNativePath, mobileBearer } from '../mobile/mobile-auth';
import { CONFIG, type Config } from '../config';

const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

// CSRF: browser writes must carry an Origin matching the LifeOS web page.
@Injectable()
export class OriginGuard implements CanActivate {
  constructor(@Inject(CONFIG) private readonly cfg: Config) {}
  canActivate(ctx: ExecutionContext): boolean {
    const req = ctx.switchToHttp().getRequest<Request>();
    if (SAFE.has(req.method)) return true;
    // Native clients do not use browser cookies. The independent session guard validates the token.
    if (!req.headers.cookie && !req.headers.origin && ((isNativePath(req.path) && mobileBearer(req)) ||
      (isMobileExchange(req.path) && req.method === 'POST' && req.is('application/json') && !req.headers.authorization))) return true;
    const origin = req.headers.origin;
    if (origin === this.cfg.WEB_ORIGIN) return true;
    throw new ForbiddenException({ code: 'forbidden', message: 'Request did not come from the LifeOS web app' });
  }
}
