import { lookup as dnsLookup } from 'node:dns/promises';
import { request as httpRequest, type IncomingMessage } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { isIP, type LookupFunction } from 'node:net';
import { fetchableUrl, isBlockedIp } from '@lifeos/shared';

export const USER_AGENT = 'LifeOS-PriceCheck/1.0';
export interface SafeResponse { status: number; body: string; bytes: Buffer; url: string }
export interface SafeFetchOptions {
  timeoutMs?: number;
  maxBytes?: number;
  maxRedirects?: number;
  resolve?: (host: string) => Promise<string[]>; // tests swap DNS
  blocked?: (ip: string) => boolean;
  accept?: string;
  connectPort?: number; // tests only: the port of a local server standing in for a store
}
export class RefusedError extends Error {}

const resolveAll = async (host: string) => (await dnsLookup(host, { all: true, verbatim: true })).map((a) => a.address);

// GET a user-supplied link without letting it reach this machine or its network: http(s) on default ports only, every address the
// name resolves to must be public, the connection goes to the address that was checked, and each redirect is checked again.
export async function safeFetch(raw: string, o: SafeFetchOptions = {}): Promise<SafeResponse> {
  const { timeoutMs = 10_000, maxBytes = 2 * 1024 * 1024, maxRedirects = 3, resolve = resolveAll, blocked = isBlockedIp, accept = 'text/html,application/xhtml+xml,text/plain;q=0.8', connectPort } = o;
  let url = raw;
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const u = fetchableUrl(url);
    if (!u) throw new RefusedError('Only http and https links on standard ports');
    const host = u.hostname.replace(/^\[|\]$/g, '');
    const addresses = isIP(host) ? [host] : await resolve(host).catch(() => []);
    if (!addresses.length) throw new RefusedError('That address does not resolve');
    if (addresses.some(blocked)) throw new RefusedError('That address is not on the public internet');
    const address = addresses[0]!;
    const family = isIP(address);
    const pinned: LookupFunction = (_h, opts, cb) => {
      if ((opts as { all?: boolean }).all) (cb as unknown as (e: null, a: { address: string; family: number }[]) => void)(null, [{ address, family }]);
      else cb(null, address, family);
    };
    const res = await new Promise<IncomingMessage>((ok, fail) => {
      const req = (u.protocol === 'https:' ? httpsRequest : httpRequest)(u, {
        method: 'GET', lookup: pinned, timeout: timeoutMs, ...(connectPort ? { port: connectPort } : {}),
        headers: { 'user-agent': USER_AGENT, accept, 'accept-language': 'en' },
      }, ok);
      req.on('timeout', () => req.destroy(new Error('Timed out')));
      req.on('error', fail);
      req.end();
    });
    if ([301, 302, 303, 307, 308].includes(res.statusCode ?? 0) && res.headers.location) {
      res.resume();
      url = new URL(res.headers.location, u).toString();
      continue;
    }
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of res) {
      size += (chunk as Buffer).length;
      if (size > maxBytes) { res.destroy(); throw new RefusedError('The page is too large'); }
      chunks.push(chunk as Buffer);
    }
    const bytes = Buffer.concat(chunks);
    return { status: res.statusCode ?? 0, body: bytes.toString('utf8'), bytes, url: u.toString() };
  }
  throw new RefusedError('Too many redirects');
}
