import { CanActivate, ExecutionContext, Injectable, SetMetadata, UnauthorizedException, createParamDecorator } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { SESSION_COOKIE, SessionService, type SessionUser } from './session.service';

const PUBLIC = 'lifeos:public';
/** Marks a route as reachable without signing in (login, health). Everything else needs a session. */
export const Public = () => SetMetadata(PUBLIC, true);

export type AuthedRequest = Request & { user?: SessionUser };
export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext) => ctx.switchToHttp().getRequest<AuthedRequest>().user);

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly sessions: SessionService) {}
  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    req.user = (await this.sessions.resolve(req.cookies?.[SESSION_COOKIE])) ?? undefined;
    if (req.user) return true;
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC, [ctx.getHandler(), ctx.getClass()])) return true;
    throw new UnauthorizedException({ code: 'unauthorized', message: 'Sign in first' });
  }
}
