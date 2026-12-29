'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { HeartPulse, RefreshCw } from 'lucide-react';
import { type Connection, type SignInStart } from '@lifeos/shared';
import { api } from '@/lib/client-api';
import { synced } from '../downtime/media';

const FRESH = 15 * 60_000;

// One press connects Google Health. After that, opening Health brings in the newest numbers.
export function GoogleHealth({ onSynced, quiet }: { quiet?: boolean; onSynced: () => Promise<void> }) {
  const [connections, setConnections] = useState<Connection[] | null>(null);
  const [googleReady, setGoogleReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  const sync = useCallback(async () => {
    setBusy(true);
    setProblem('');
    try {
      const row = await api<Connection>('/connections/googlehealth/sync', { method: 'POST' });
      setConnections((cs) => cs && cs.map((c) => (c.provider === row.provider ? row : c)));
      await onSynced();
    } catch (e) { setProblem(e instanceof Error ? e.message : 'That did not work'); }
    setBusy(false);
  }, [onSynced]);

  useEffect(() => {
    api<{ googleReady: boolean; connections: Connection[] }>('/connections').then((r) => {
      setConnections(r.connections);
      setGoogleReady(r.googleReady);
      const c = r.connections.find((x) => x.provider === 'googlehealth');
      if (c?.status === 'connected' && Date.now() - Date.parse(c.lastSyncAt ?? '1970-01-01') > FRESH) void sync();
    }, () => undefined);
  }, [sync]);

  async function signIn() {
    setBusy(true);
    try {
      window.location.assign((await api<SignInStart>('/connections/googlehealth/sign-in', { method: 'POST' })).url);
    } catch (e) { setProblem(e instanceof Error ? e.message : 'That did not work'); setBusy(false); }
  }

  if (!connections) return null;
  const c = connections.find((x) => x.provider === 'googlehealth');
  const ready = c && c.status !== 'setup';
  const error = problem || (c?.status === 'error' && c.lastError);
  return (
    <section className="card" aria-label="Google Health">
      <div className="w-row" style={{ flexWrap: 'wrap' }}>
        <HeartPulse size={18} aria-hidden />
        <span style={{ flex: 1, minWidth: 180 }}>{ready ? <>Google Health <span className="sub">· {busy ? 'updating…' : `last updated ${synced(c.lastSyncAt)}`}</span></> : quiet ? 'Optional: fill in steps, sleep and heart rate from Google Health.' : 'Bring in your steps, sleep and heart rate from Google Health.'}</span>
        {ready && <button className="btn" disabled={busy} onClick={() => void sync()}><RefreshCw size={14} /> Update</button>}
        {(!ready || c.status === 'error') && (googleReady
          ? <button className={quiet ? 'btn' : 'btn p'} disabled={busy} onClick={() => void signIn()}>{ready ? 'Sign in again' : 'Connect Google Health'}</button>
          : <Link className={quiet ? 'btn' : 'btn p'} href="/settings/connections">Set up Google Health</Link>)}
      </div>
      {error && <span role="status" className="err">{error}</span>}
    </section>
  );
}
