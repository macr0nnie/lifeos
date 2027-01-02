import { CallHandler, Controller, ExecutionContext, Get, Injectable, NestInterceptor, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { randomUUID } from 'node:crypto';
import type { Response } from 'express';
import { tap } from 'rxjs';
import { CHANGED_HEADER, type Changes } from '@lifeos/shared';
import { CurrentUser, type AuthedRequest } from '../auth/session.guard';
import type { SessionUser } from '../auth/session.service';

// shortcut: counted in memory, so it misses a second API process; move it to the database if there ever is one.
const boot = randomUUID();
const counts = new Map<string, number>(); // by user
/** Makes this person's open pages load again. */
export const countChange = (userId: string) => { counts.set(userId, (counts.get(userId) ?? 0) + 1); };

const NOT_A_SAVE = 'lifeos:not-a-save';
/** Marks a write that saves nothing itself, so it is not counted. */
export const NotASave = () => SetMetadata(NOT_A_SAVE, true);

// Counts every finished save. The header tells the page that made it that this one was its own.
@Injectable()
export class ChangesInterceptor implements NestInterceptor {
  constructor(private readonly reflector: Reflector) {}
  intercept(ctx: ExecutionContext, next: CallHandler) {
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    const user = req.user?.id;
    if (req.method === 'GET' || !user || this.reflector.get<boolean>(NOT_A_SAVE, ctx.getHandler())) return next.handle();
    return next.handle().pipe(tap(() => {
      countChange(user);
      const res = ctx.switchToHttp().getResponse<Response>();
      if (!res.headersSent) res.setHeader(CHANGED_HEADER, '1');
    }));
  }
}

@Controller('changes')
export class ChangesController {
  @Get() changes(@CurrentUser() u: SessionUser): Changes { return { boot, count: counts.get(u.id) ?? 0 }; }
}
