import type { ScreenPayload } from './screenTime';
import type { Op, Snapshot } from './model';
import type { HealthPayload } from './healthConnect';
export interface Connection { origin: string; token: string; user: Snapshot['user'] }
export function normalizeOrigin(text: string): string {
  const url = new URL(text.trim());
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || url.pathname !== '/') throw new Error('Use the full HTTPS LifeOS server address (without a page path).');
  return url.origin;
}
export class ApiError extends Error { constructor(readonly status: number, message: string) { super(message); } }
async function request<T>(origin: string, path: string, method = 'GET', body?: unknown, token?: string): Promise<T> {
  const c = new AbortController(); const timeout = setTimeout(() => c.abort(), 12_000);
  try {
    const res = await fetch(origin + '/api/v1/mobile' + path, {method,credentials:'omit',redirect:'error',headers:{'Accept':'application/json',...(body === undefined ? {} : {'Content-Type':'application/json'}),...(token ? {'Authorization':'Bearer '+token} : {})},body:body === undefined ? undefined : JSON.stringify(body),signal:c.signal});
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new ApiError(res.status, typeof data?.error?.message === 'string' ? data.error.message : `Server responded ${res.status}`);
    if (data == null) throw new ApiError(502, 'Unexpected response. Confirm that LifeOS mobile sync is installed on the server.');
    return data as T;
  } finally { clearTimeout(timeout); }
}
export async function exchange(origin: string, code: string): Promise<Connection> {
  origin = normalizeOrigin(origin);
  const {token,user} = await request<{token:string;user:Snapshot['user']}>(origin,'/pair-exchange','POST',{code:code.trim()});
  if (!token || !user?.id) throw new Error('The pairing response was invalid.');
  return {origin,token,user};
}
export const pull = (c: Connection, date: string) => request<Snapshot>(c.origin,'/snapshot?today='+encodeURIComponent(date),'GET',undefined,c.token);
export const submit = (c: Connection, op: Op) => request<{ok:true;result:unknown}>(c.origin,'/ops','POST',{id:op.id,command:op.command},c.token);
export const healthUpload = (c: Connection,payload:HealthPayload) => request<{applied:HealthPayload['metrics'];skipped:HealthPayload['metrics']}>(c.origin,'/health','PUT',payload,c.token);
export const revoke = (c:Connection) => request(c.origin,'/revoke','POST',undefined,c.token);

export const screenUpload=(c:Connection,payload:ScreenPayload)=>request<{applied:string[]}>(c.origin,'/screen-time','PUT',payload,c.token);
