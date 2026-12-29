import type { Request } from 'express';

const MOBILE = '/api/v1/mobile/';
const normalize = (path: string) => path.toLowerCase().replace(/\/+$/, '');
export const isMobilePath = (path: string) => normalize(path).startsWith(MOBILE);
export const isMobilePairCode = (path: string) => normalize(path) === MOBILE + 'pair-code';
export const isMobileExchange = (path: string) => normalize(path) === MOBILE + 'pair-exchange';
export const isMobileOps = (path: string) => normalize(path) === MOBILE + 'ops';
export const isNativePath = (path: string) => isMobilePath(path) && !isMobilePairCode(path) && !isMobileExchange(path);
export const PAIR_PATTERN = /^pair_[A-Za-z0-9_-]{43}$/;
export const MOBILE_TOKEN_PATTERN = /^mobile_[A-Za-z0-9_-]{43}$/;
export function mobileBearer(req: Request): string | undefined {
  const match = /^Bearer (mobile_[A-Za-z0-9_-]{43})$/.exec(req.headers.authorization ?? '');
  return match?.[1];
}
