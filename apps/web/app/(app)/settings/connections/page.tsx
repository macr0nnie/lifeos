'use client';
import { useEffect, useState } from 'react';
import { RefreshCw, Unplug } from 'lucide-react';
import type { Connection, ConnectionProvider } from '@lifeos/shared';
import { api } from '@/lib/client-api';
import { Toast } from '@/components/Toast';
import { synced } from '../../downtime/media';
import '../../life.css';

interface Field { name: 'url' | 'vault' | 'apiKey'; label: string; placeholder: string }
interface Service { provider: ConnectionProvider; name: string; fills: string; fields: Field[]; help: React.ReactNode }
const SERVICES: Service[] = [
  {
    provider: 'tmdb', name: 'TMDB', fills: 'Shows and films in Downtime’s search: titles, posters and details. Anime and manga need no key.',
    fields: [{ name: 'apiKey', label: 'API Read Access Token', placeholder: 'eyJ…' }],
    help: <>Free: on themoviedb.org, make an account, then Settings → API. Copy the long <b>API Read Access Token</b>, not the short key. This product uses the TMDB API but is not endorsed or certified by TMDB.</>,
  },
  {
    provider: 'obsidian', name: 'Obsidian', fills: 'The Notes page and notes linked to projects. LifeOS only reads; Obsidian has to be open.',
    fields: [
      { name: 'vault', label: 'Vault name', placeholder: 'My Vault' },
      { name: 'url', label: 'Obsidian address', placeholder: 'http://host.docker.internal:27123' },
      { name: 'apiKey', label: 'API key', placeholder: 'From the plugin’s settings' },
    ],
    help: <>In Obsidian: Settings → Community plugins → Browse, install and enable <b>Local REST API</b>. In its settings, turn on <b>Enable HTTP server</b> and copy the API key. With Obsidian and LifeOS on the same PC, use the address <code>http://host.docker.internal:27123</code>. The plugin is made by the community, not by Obsidian, and its key can also change notes, so keep it private.</>,
  },
  {
    provider: 'bookorbit', name: 'BookOrbit', fills: 'Books you are reading, on Home (Reading & watching) and Downtime. Read-only; synced every 6 hours.',
    fields: [
      { name: 'url', label: 'BookOrbit address', placeholder: 'http://192.168.1.20:port' },
      { name: 'apiKey', label: 'API key', placeholder: 'bok_…' },
    ],
    help: <>In BookOrbit: Settings → You → API keys → new key with <b>Read</b> access only and an expiry date.</>,
  },
];
const tint = (color: string) => ({ background: `color-mix(in srgb, var(--${color}) 18%, transparent)` });

export default function ConnectionsPage() {
  const [data, setData] = useState<{ keySet: boolean; connections: Connection[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  const load = () => api<{ keySet: boolean; connections: Connection[] }>('/connections').then(setData, (e) => setNotice(e.message));
  useEffect(() => { void load(); }, []);
  if (!data) return null;

  // Resolves to whether it worked, so a form keeps what was typed when it didn't.
  async function run(request: () => Promise<unknown>, done: string) {
    setBusy(true);
    let ok = true;
    try { await request(); await load(); setNotice(done); } catch (e) { ok = false; setNotice(e instanceof Error ? e.message : 'That did not work'); }
    setBusy(false);
    return ok;
  }

  return (
    <div className="split">
      <div className="split-main life">
        <div><h1>Connections</h1><div className="sub" style={{ marginTop: 6 }}>Add your keys here. They are stored encrypted, never shown again, and work right away.</div></div>
        {!data.keySet && <div className="card" role="alert">Connections are off: LifeOS could not make its encryption key. See “Connections” in the README.</div>}
        {SERVICES.map((s) => <ServiceCard key={s.provider} service={s} connection={data.connections.find((c) => c.provider === s.provider)} off={busy || !data.keySet} run={run} />)}
        <span className="sub" style={{ fontSize: 12 }}>AniList and IMDb are one-time imports, on the Downtime page.</span>
      </div>
      <Toast notice={notice} onClose={() => setNotice('')} />
    </div>
  );
}

function ServiceCard({ service: s, connection: c, off, run }: { service: Service; connection?: Connection; off: boolean; run: (request: () => Promise<unknown>, done: string) => Promise<boolean> }) {
  const [values, setValues] = useState<Partial<Record<Field['name'], string>>>({});
  const connect = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = Object.fromEntries(s.fields.map((f) => [f.name, (values[f.name] ?? '').trim()]));
    if (await run(() => api(`/connections/${s.provider}`, { method: 'PUT', body }), `${s.name} saved`)) setValues({});
  };
  return (
    <section className="card" aria-labelledby={`h-${s.provider}`}>
      <div className="w-row">
        <h2 id={`h-${s.provider}`} style={{ flex: 1, margin: 0, fontSize: 16 }}>{s.name}</h2>
        <span className="chip" style={!c ? { background: 'var(--surface0)' } : tint(c.status === 'error' ? 'red' : 'green')}>{!c ? 'Not connected' : c.status === 'error' ? 'Error' : 'Connected'}</span>
      </div>
      <span className="sub">Fills: {s.fills}</span>
      {c && (
        <>
          <span className="sub">{c.url && `${c.url} · `}last checked {synced(c.lastSyncAt)}</span>
          {c.lastError && <span role="status" style={{ color: 'var(--red)' }}>{c.lastError}</span>}
          <div className="w-row">
            <button className="btn" disabled={off} onClick={() => void run(() => api(`/connections/${s.provider}/sync`, { method: 'POST' }), `${s.name} checked`)}><RefreshCw size={14} /> Sync now</button>
            <button className="btn g" disabled={off} onClick={() => void run(() => api(`/connections/${s.provider}`, { method: 'DELETE' }), `Disconnected. Revoke the key in ${s.name} too.`)}><Unplug size={14} /> Disconnect</button>
          </div>
        </>
      )}
      <form onSubmit={connect} aria-label={c ? `Replace ${s.name} key` : `Connect ${s.name}`} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <span className="lab">{c ? 'Replace the key' : 'Connect'}</span>
        {s.fields.map((f) => (
          <label key={f.name} className="field-row">{f.label}
            <input className="field" required type={f.name === 'apiKey' ? 'password' : 'text'} autoComplete="off" value={values[f.name] ?? ''} onChange={(e) => setValues((v) => ({ ...v, [f.name]: e.target.value }))} placeholder={f.placeholder} />
          </label>
        ))}
        <span className="sub" style={{ fontSize: 12 }}>{s.help}</span>
        <button className="btn p" style={{ alignSelf: 'flex-start' }} disabled={off}>{c ? 'Save' : 'Connect'}</button>
      </form>
    </section>
  );
}
