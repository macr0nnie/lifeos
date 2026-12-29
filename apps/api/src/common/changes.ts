import { CallHandler, Controller, ExecutionContext, Get, Injectable, NestInterceptor } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Response } from 'express';
import { tap } from 'rxjs';
import { CHANGED_HEADER, type Changes } from '@lifeos/shared';
import { CurrentUser, type AuthedRequest } from '../auth/session.guard';
import type { SessionUser } from '../auth/session.service';

// shortcut: counted in memory, so it misses the background syncs and a second API process; move it to the database if either matters.
const boot = randomUUID();
const counts = new Map<string, number>(); // per account, so one person's saves never reload another's pages

// Counts every finished save. The header tells the page that made it that this one was its own.
@Injectable()
export class ChangesInterceptor implements NestInterceptor {
  intercept(ctx: ExecutionContext, next: CallHandler) {
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    const user = req.user;
    if (req.method === 'GET' || !user) return next.handle();
    return next.handle().pipe(tap(() => {
      counts.set(user.id, (counts.get(user.id) ?? 0) + 1);
      const res = ctx.switchToHttp().getResponse<Response>();
      if (!res.headersSent) res.setHeader(CHANGED_HEADER, '1');
    }));
  }
}

@Controller('changes')
export class ChangesController {
  @Get() changes(@CurrentUser() u: SessionUser): Changes { return { boot, count: counts.get(u.id) ?? 0 }; }
}
