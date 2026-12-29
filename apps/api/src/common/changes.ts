import { CallHandler, Controller, ExecutionContext, Get, Injectable, NestInterceptor } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Response } from 'express';
import { tap } from 'rxjs';
import { CHANGED_HEADER, type Changes } from '@lifeos/shared';
import type { AuthedRequest } from '../auth/session.guard';

// shortcut: counted in memory, so it misses the background syncs and a second API process; move it to the database if either matters.
const now: Changes = { boot: randomUUID(), count: 0 };

// Counts every finished save. The header tells the page that made it that this one was its own.
@Injectable()
export class ChangesInterceptor implements NestInterceptor {
  intercept(ctx: ExecutionContext, next: CallHandler) {
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    if (req.method === 'GET' || !req.user) return next.handle();
    return next.handle().pipe(tap(() => {
      now.count++;
      const res = ctx.switchToHttp().getResponse<Response>();
      if (!res.headersSent) res.setHeader(CHANGED_HEADER, '1');
    }));
  }
}

@Controller('changes')
export class ChangesController {
  @Get() changes(): Changes { return now; }
}
