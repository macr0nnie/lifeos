'use client';
import { useEffect, useState } from 'react';
import { RefreshCw, Unplug } from 'lucide-react';
import type { Connection } from '@lifeos/shared';
import { api } from '@/lib/client-api';
import { Toast } from '@/components/Toast';
import { synced } from '../../downtime/media';
import '../../life.css';

export default function ConnectionsPage() {
  const [data, setData] = useState<{ keySet: boolean; tmdb: boolean; connections: Connection[] } | null>(null);
  const [url, setUrl] = useState('');
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  const load = () => api<{ keySet: boolean; tmdb: boolean; connections: Connection[] }>('/connections').then(setData, (e) => setNotice(e.message));
  useEffect(() => { void load(); }, []);
  if (!data) return null;
  const bo = data.connections.find((c) => c.provider === 'bookorbit');

  async function run(request: () => Promise<unknown>, done: string) {
    setBusy(true);
    try { await request(); await load(); setNotice(done); } catch (e) { setNotice(e instanceof Error ? e.message : 'That did not work'); }
    setBusy(false);
  }
  const connect = (e: React.FormEvent) => {
    e.preventDefault();
    void run(async () => { await api('/connections/bookorbit', { method: 'PUT', body: { url: url.trim(), apiKey: key.trim() } }); setKey(''); }, 'BookOrbit saved');
  };

  return (
    <div className="split">
      <div className="split-main life">
        <div><h1>Connections</h1><div className="sub" style={{ marginTop: 6 }}>Services LifeOS reads from with an official key. Keys are stored encrypted and never shown again.</div></div>
        {!data.keySet && <div className="card" role="alert">Connections are off: set <code>CONNECTIONS_KEY</code> in <code>infra/.env</code> (see the README), then restart LifeOS.</div>}

        <section className="card" aria-labelledby="h-bookorbit">
          <div className="w-row">
            <h2 id="h-bookorbit" style={{ flex: 1, margin: 0, fontSize: 16 }}>BookOrbit</h2>
            <span className="chip" style={bo?.status === 'error' ? { background: 'color-mix(in srgb, var(--red) 18%, transparent)' } : bo ? { background: 'color-mix(in srgb, var(--green) 18%, transparent)' } : { background: 'var(--surface0)' }}>
              {!bo ? 'Not connected' : bo.status === 'error' ? 'Error' : 'Connected'}
            </span>
          </div>
          <span className="sub">Fills: books you are reading, on Home (Reading & watching) and Downtime. Read-only; synced every 6 hours.</span>
          {bo && (
            <>
              <span className="sub">{bo.url} · last synced {synced(bo.lastSyncAt)}</span>
              {bo.lastError && <span role="status" style={{ color: 'var(--red)' }}>{bo.lastError}</span>}
              <div className="w-row">
                <button className="btn" disabled={busy} onClick={() => void run(() => api('/connections/bookorbit/sync', { method: 'POST' }), 'Synced')}><RefreshCw size={14} /> Sync now</button>
                <button className="btn g" disabled={busy} onClick={() => void run(() => api('/connections/bookorbit', { method: 'DELETE' }), 'Disconnected. Revoke the key in BookOrbit too.')}><Unplug size={14} /> Disconnect</button>
              </div>
            </>
          )}
          <form onSubmit={connect} aria-label={bo ? 'Replace BookOrbit key' : 'Connect BookOrbit'} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <span className="lab">{bo ? 'Replace the address or key' : 'Connect'}</span>
            <label className="field-row">BookOrbit address<input className="field" required value={url} onChange={(e) => setUrl(e.target.value)} placeholder="http://192.168.1.20:port" /></label>
            <label className="field-row">API key<input className="field" required type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} placeholder="bok_…" /></label>
            <span className="sub" style={{ fontSize: 12 }}>In BookOrbit: Settings → You → API keys → new key with <b>Read</b> access only and an expiry date.</span>
            <button className="btn p" style={{ alignSelf: 'flex-start' }} disabled={busy || !data.keySet}>{bo ? 'Save' : 'Connect'}</button>
          </form>
        </section>
        <section className="card" aria-labelledby="h-tmdb">
          <div className="w-row">
            <h2 id="h-tmdb" style={{ flex: 1, margin: 0, fontSize: 16 }}>TMDB</h2>
            <span className="chip" style={{ background: data.tmdb ? 'color-mix(in srgb, var(--green) 18%, transparent)' : 'var(--surface0)' }}>{data.tmdb ? 'Key set' : 'No key'}</span>
          </div>
          <span className="sub">Fills: titles, posters and details when you search shows and films on Downtime. Anime and manga search uses Kitsu and needs no key.</span>
          {!data.tmdb && <span className="sub">Make a free account on themoviedb.org, then Settings → API. Copy the long <b>API Read Access Token</b> into <code>infra/.env</code> as <code>TMDB_TOKEN=…</code> and restart LifeOS.</span>}
          <span className="sub" style={{ fontSize: 12 }}>This product uses the TMDB API but is not endorsed or certified by TMDB.</span>
        </section>
        <span className="sub" style={{ fontSize: 12 }}>AniList and IMDb are one-time imports, on the Downtime page.</span>
      </div>
      <Toast notice={notice} onClose={() => setNotice('')} />
    </div>
  );
}
