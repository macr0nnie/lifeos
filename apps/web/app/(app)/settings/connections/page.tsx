'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { BookOpen, CalendarDays, Clapperboard, ExternalLink, Gamepad2, GitBranch, GraduationCap, HardDrive, HeartPulse, Images, KeyRound, ListVideo, LogIn, NotebookText, RefreshCw, Search, Tag, Unplug, type LucideIcon } from 'lucide-react';
import { isGoogle, isSharedCatalog, showsPage, SIGN_IN_PROVIDERS, type CatalogAvailability, type Connection, type ConnectionList, type ConnectionProvider, type Playlist, type SignInProvider, type SignInStart } from '@lifeos/shared';
import { useAppSettings } from '@/lib/app-settings';
import { api } from '@/lib/client-api';
import { synced } from '@/lib/dates';
import { Toast } from '@/components/Toast';
import '../../life.css';
import './connections.css';

interface Field { name: 'url' | 'vault' | 'apiKey' | 'clientId' | 'clientSecret'; label: string; placeholder: string }
interface Service { provider: ConnectionProvider; name: string; icon: LucideIcon; fills: string; page: { href: string; label: string }; fields: Field[]; help: React.ReactNode }
const SECRET = new Set<Field['name']>(['apiKey', 'clientSecret']);
const GOOGLE_FIELDS: Field[] = [
  { name: 'clientId', label: 'Client ID', placeholder: '….apps.googleusercontent.com' },
  { name: 'clientSecret', label: 'Client secret', placeholder: 'From the same page' },
];
const OWNER_ONLY = new Set<ConnectionProvider>(['obsidian', 'bookorbit']);
const SERVICES: Service[] = [
  {
    provider: 'google', name: 'Google Calendar', icon: CalendarDays, fills: 'Your Google Calendar events. Read-only.', page: { href: '/calendar', label: 'Calendar' },
    fields: GOOGLE_FIELDS,
    help: <GoogleHelp />,
  },
  {
    provider: 'googlehealth', name: 'Google Health', icon: HeartPulse, fills: 'Your steps, sleep and resting heart rate, from the Google Health app. Read-only.', page: { href: '/health', label: 'Health' },
    fields: GOOGLE_FIELDS, help: <GoogleHelp />,
  },
  {
    provider: 'youtube', name: 'YouTube', icon: ListVideo, fills: 'One playlist into Learning. Read-only. It can be another Google account than your calendar’s.', page: { href: '/learning', label: 'Learning' },
    fields: GOOGLE_FIELDS, help: <GoogleHelp />,
  },
  {
    provider: 'drive', name: 'Google Drive', icon: HardDrive, fills: 'Send project files to Drive or Google Sheets, and show Sheets on a project. LifeOS sees only the files it makes and the ones you pick.', page: { href: '/projects', label: 'Projects' },
    fields: GOOGLE_FIELDS, help: <GoogleHelp />,
  },
  {
    provider: 'github', name: 'GitHub', icon: GitBranch, fills: 'A project’s cards matched with GitHub issues, how far its branches and pull requests are, and details of your private repos. Cards go to GitHub only for projects where you turn that on.', page: { href: '/projects', label: 'Projects' },
    fields: [], help: null,
  },
  {
    provider: 'steam', name: 'Steam', icon: Gamepad2, fills: 'Games you played in the last two weeks, with hours, on Downtime.', page: { href: '/downtime', label: 'Downtime' },
    fields: [{ name: 'apiKey', label: 'Steam Web API key', placeholder: '32 letters and digits' }],
    help: <>Only once: get your free key at <a href="https://steamcommunity.com/dev/apikey" target="_blank" rel="noreferrer noopener">steamcommunity.com/dev/apikey</a>. For the domain name, any name of yours is fine, such as <code>localhost</code>. Steam then asks you to sign in on its own page.</>,
  },
  {
    provider: 'tmdb', name: 'TMDB', icon: Clapperboard, fills: 'Shows and films in Downtime’s search: titles, posters and details. Anime and manga need no key.', page: { href: '/downtime', label: 'Downtime' },
    fields: [{ name: 'apiKey', label: 'API Read Access Token', placeholder: 'eyJ…' }],
    help: <>Free: on themoviedb.org, make an account, then Settings → API. Copy the long <b>API Read Access Token</b>, not the short key. This product uses the TMDB API but is not endorsed or certified by TMDB.</>,
  },
  {
    provider: 'serpapi', name: 'Google Images', icon: Search, fills: 'Search Google Images from your boards, through SerpApi.', page: { href: '/boards', label: 'Boards' },
    fields: [{ name: 'apiKey', label: 'SerpApi key', placeholder: 'From your SerpApi account' }],
    help: <>Sign in on serpapi.com and copy the key from <a href="https://serpapi.com/manage-api-key" target="_blank" rel="noreferrer noopener">serpapi.com/manage-api-key</a>. The free plan had 250 searches a month on 31 December 2026. Pictures on the web usually belong to someone, so keep the ones you save to yourself.</>,
  },
  {
    provider: 'rawg', name: 'RAWG', icon: Gamepad2, fills: 'Games in Downtime’s search, with covers and platforms. Without it, search finds Switch games by name only.', page: { href: '/downtime', label: 'Downtime' },
    fields: [{ name: 'apiKey', label: 'API key', placeholder: 'From your RAWG account' }],
    help: <>Free for personal use: make an account on <a href="https://rawg.io/apidocs" target="_blank" rel="noreferrer noopener">rawg.io/apidocs</a>, then <b>Get API key</b>.</>,
  },
  {
    provider: 'pixabay', name: 'Pixabay', icon: Images, fills: 'Free photos to search and save on your boards.', page: { href: '/boards', label: 'Boards' },
    fields: [{ name: 'apiKey', label: 'API key', placeholder: 'From your Pixabay account' }],
    help: <>Free: sign in on pixabay.com, then open <a href="https://pixabay.com/api/docs/" target="_blank" rel="noreferrer noopener">pixabay.com/api/docs</a>. Your key is under <b>Search images</b>, next to <b>key (required)</b>.</>,
  },
  {
    provider: 'pexels', name: 'Pexels', icon: Images, fills: 'The same photo search, used when Pixabay is not connected.', page: { href: '/boards', label: 'Boards' },
    fields: [{ name: 'apiKey', label: 'API key', placeholder: 'From your Pexels account' }],
    help: <>Pexels had paused new keys on 30 December 2026. If you have one, or it gives them out again, it is at <a href="https://www.pexels.com/api/" target="_blank" rel="noreferrer noopener">pexels.com/api</a>.</>,
  },
  {
    provider: 'obsidian', name: 'Obsidian', icon: NotebookText, fills: 'The Notes page and notes linked to projects. LifeOS only reads; Obsidian has to be open.', page: { href: '/notes', label: 'Notes' },
    fields: [
      { name: 'vault', label: 'Vault name', placeholder: 'My Vault' },
      { name: 'url', label: 'Obsidian address', placeholder: 'http://host.docker.internal:27123' },
      { name: 'apiKey', label: 'API key', placeholder: 'From the plugin’s settings' },
    ],
    help: <>In Obsidian: Settings → Community plugins → Browse, install and enable <b>Local REST API</b>. In its settings, turn on <b>Enable HTTP server</b> and copy the API key. With Obsidian and LifeOS on the same PC, use the address <code>http://host.docker.internal:27123</code>. The plugin is made by the community, not by Obsidian, and its key can also change notes, so keep it private.</>,
  },
  {
    provider: 'bookorbit', name: 'BookOrbit', icon: BookOpen, fills: 'Books you are reading, on Home (Reading and watching) and Downtime. Read-only; synced every 6 hours.', page: { href: '/downtime', label: 'Downtime' },
    fields: [
      { name: 'url', label: 'BookOrbit address', placeholder: 'http://192.168.1.20:port' },
      { name: 'apiKey', label: 'API key', placeholder: 'bok_…' },
    ],
    help: <>In BookOrbit: Settings → You → API keys → new key with <b>Read</b> access only and an expiry date.</>,
  },
  {
    provider: 'dekudeals', name: 'Deku Deals', icon: Tag, fills: 'Your Switch games, from your wishlist or collection, on Downtime.', page: { href: '/downtime', label: 'Downtime' },
    fields: [{ name: 'url', label: 'Share link', placeholder: 'https://www.dekudeals.com/wishlist/…' }],
    help: <>On Deku Deals, open your wishlist or collection, press <b>Share</b> and copy the link. Anyone with that link can see the list. Deku Deals has no official way to connect, so this may stop working if they change their site.</>,
  },
  {
    provider: 'coursera', name: 'Coursera', icon: GraduationCap, fills: 'Your upcoming deadlines, as tasks. One is ticked when it leaves your Coursera calendar.', page: { href: '/tasks', label: 'Tasks' },
    fields: [{ name: 'url', label: 'Calendar link', placeholder: 'https://www.coursera.org/api/rest/v1/learnercalendars/…' }],
    help: <>On Coursera, open <a href="https://www.coursera.org/account-settings?tab=Calendar" target="_blank" rel="noreferrer noopener">Settings → Calendar Sync</a>, press <b>Add calendar</b> next to <b>Other calendar</b> and copy the link. Anyone with it can see your deadlines, so keep it private. If your dates have passed, reset the deadlines in the course; Coursera takes up to two days to update the link.</>,
  },
];
const tint = (color: string) => ({ background: `color-mix(in srgb, var(--${color}) 18%, transparent)` });
const canSignIn = (p: ConnectionProvider): p is SignInProvider => (SIGN_IN_PROVIDERS as readonly string[]).includes(p);
const RESULT: Record<string, (name: string) => string> = {
  done: (n) => `Signed in to ${n}`,
  expired: (n) => `That ${n} sign-in took too long. Press the button again.`,
  failed: (n) => `The ${n} sign-in did not work. Try again; the API log says why.`,
};

// Only shown after a click, so there is always a window.
function GoogleHelp() {
  return (
    <>
      Only once. A LifeOS administrator registers a Google app for this site address; everyone signs in to their own account. A private installation may use its own project:
      <ol>
        <li>On <a href="https://console.cloud.google.com/" target="_blank" rel="noreferrer noopener">console.cloud.google.com</a>, make a project and enable <b>Google Calendar API</b> and <b>YouTube Data API v3</b>. For Google Drive, enable <b>Google Drive API</b> and <b>Google Picker API</b> too; for Google Health (only after any required verification), <b>Google Health API</b>.</li>
        <li>Set up the consent screen as <b>External</b>, register the HTTPS address of this site, then <b>publish</b> it. Left in Testing, Google signs everyone out every 7 days. A public site may need Google’s scope verification before others use it.</li>
        <li>Create an OAuth client of type <b>Web application</b> with this redirect address: <code>{window.location.origin}/api/v1/connections/google/callback</code></li>
        <li>Save the client ID and secret here. Use a dedicated client for the hosted site, not credentials copied from another installation.</li>
      </ol>
    </>
  );
}

export default function ConnectionsPage() {
  const [data, setData] = useState<ConnectionList | null>(null);
  const { app } = useAppSettings();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  const load = () => api<ConnectionList>('/connections').then(setData, (e) => setNotice(e.message));
  useEffect(() => {
    void load().then(() => {
      // Back from a service's sign-in page.
      const q = new URLSearchParams(window.location.search);
      const service = SERVICES.find((s) => s.provider === q.get('service'));
      if (!service) return;
      setNotice(RESULT[q.get('result') ?? '']?.(service.name) ?? '');
      window.history.replaceState(null, '', window.location.pathname);
    });
  }, []);
  if (!data) return <div className="life"><header className="page-top"><h1>Connections</h1></header><section className="card" role="status">{notice || 'Loading your connections…'}{notice && <button className="btn" onClick={() => void load()}>Try again</button>}</section></div>;

  // Resolves to whether it worked, so a form keeps what was typed when it didn't.
  async function run(request: () => Promise<unknown>, done: string, reload = true) {
    setBusy(true);
    let ok = true;
    try { await request(); if (reload) await load(); setNotice(done); } catch (e) { ok = false; setNotice((e as { details?: { message: string }[] }).details?.[0]?.message ?? (e instanceof Error ? e.message : 'That did not work')); }
    setBusy(false);
    return ok;
  }

  const find = (s: Service) => data.connections.find((c) => c.provider === s.provider);
  const isConnected = (s: Service) => { const c = find(s); return !!c && c.status !== 'setup'; };
  const managed = data.managedConnections === true;
  const memberShared = (s: Service) => managed && !data.isOwner && (isGoogle(s.provider) || isSharedCatalog(s.provider));
  const providedCatalog = (s: Service) => managed && !data.isOwner && isSharedCatalog(s.provider) && !find(s);
  const disabled = (s: Service) => data.disabledProviders?.includes(s.provider) ?? false;
  const card = (s: Service) => <ServiceCard key={s.provider} service={s} connection={find(s)} off={busy || !data.keySet} run={run} setUp={isGoogle(s.provider) && data.googleReady}
    managed={managed} memberShared={memberShared(s)} adminGoogle={managed && data.isOwner && isGoogle(s.provider)} disabled={disabled(s)}
    catalog={providedCatalog(s) && isSharedCatalog(s.provider) ? (data.catalogs?.[s.provider] ?? 'unavailable') : undefined} />;
  const allowed = SERVICES.filter((s) => data.isOwner || !OWNER_ONLY.has(s.provider));
  const offered = allowed.filter((s) => find(s) || showsPage(app, s.page.href.slice(1)) || (managed && data.isOwner && (isGoogle(s.provider) || isSharedCatalog(s.provider))));
  const groups = [
    { id: 'connected', title: managed ? 'Your connections' : 'Connected', services: offered.filter((s) => !disabled(s) && isConnected(s)) },
    { id: 'catalogs', title: 'Catalogs provided by LifeOS', services: offered.filter(providedCatalog) },
    { id: 'sign-in', title: 'Sign in to connect', services: offered.filter((s) => !disabled(s) && !isConnected(s) && canSignIn(s.provider)) },
    { id: 'key', title: 'Connect with a key or link', services: offered.filter((s) => !disabled(s) && !isConnected(s) && !canSignIn(s.provider) && !providedCatalog(s)) },
    { id: 'unavailable', title: 'Unavailable on hosted LifeOS', services: offered.filter(disabled) },
  ].filter((g) => g.services.length);
  return (
    <div className="split">
      <div className="split-main sheets life">
        <header className="page-top"><div><h1>Connections</h1><div className="sub">Bring your other apps into LifeOS. Sign-ins and keys are stored encrypted, never shown again, and only used to read; Google Drive also adds the files you send it.</div></div></header>
        {app.plain && <p className="card" style={{ margin: 0 }}>All of these are optional. LifeOS works with what you type yourself.</p>}
        {managed && <p className="card" style={{ margin: 0 }}>{data.isOwner
          ? 'Administrator setup: configure Google once and add the supported public catalog keys. Your own sign-in is separate; members never see these credentials.'
          : 'The LifeOS administrator sets up Google and shared catalogs. Just sign in to your own account when a service is ready. A few services still require your personal key or share link.'}</p>}
        {!data.keySet && <div className="card" role="alert">Connections are off: LifeOS could not make its encryption key. See “Connections” in the README.</div>}
        {groups.map((g) => (
          <section key={g.id} className="conn-group" aria-labelledby={`g-${g.id}`}>
            <h2 id={`g-${g.id}`} className="lab">{g.title}</h2>
            <div className="conn-grid">{g.services.map(card)}</div>
          </section>
        ))}
        {offered.length < allowed.length && <span className="sub">{allowed.length - offered.length} more, for pages you haven’t added. <Link href="/settings/pages">Choose pages</Link></span>}
      </div>
      <Toast notice={notice} onClose={() => setNotice('')} />
    </div>
  );
}

// Leaves for the service's own sign-in page. GitHub's app is made by posting a form to it.
async function goSignIn(provider: SignInProvider) {
  const { url, manifest } = await api<SignInStart>(`/connections/${provider}/sign-in`, { method: 'POST' });
  if (!manifest) { window.location.assign(url); return; }
  const form = Object.assign(document.createElement('form'), { method: 'post', action: url });
  form.append(Object.assign(document.createElement('input'), { type: 'hidden', name: 'manifest', value: manifest }));
  document.body.append(form);
  form.submit();
}

function ServiceCard({ service: s, connection: c, off, run, setUp, managed, memberShared, adminGoogle, disabled, catalog }: {
  setUp: boolean; service: Service; connection?: Connection; off: boolean;
  run: (request: () => Promise<unknown>, done: string, reload?: boolean) => Promise<boolean>;
  managed: boolean; memberShared: boolean; adminGoogle: boolean; disabled: boolean; catalog?: CatalogAvailability;
}) {
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState<Partial<Record<Field['name'], string>>>({});
  const provider = s.provider;
  const signIn = canSignIn(provider) ? () => run(() => goSignIn(provider), `Opening ${s.name}…`, false) : null;
  const ready = c && c.status !== 'setup';
  const canSetUp = !memberShared && !disabled;
  const sharedGoogleSetup = adminGoogle && !disabled;
  const disconnectLabel = sharedGoogleSetup ? c?.status === 'setup' ? 'Remove app setup' : 'Disconnect my account' : 'Disconnect';
  const disconnectMessage = sharedGoogleSetup ? c?.status === 'setup' ? 'Shared app setup removed.' : 'Disconnected. Shared Google app setup kept.'
    : provider === 'dekudeals' || provider === 'coursera' ? 'Disconnected' : `Disconnected. Remove LifeOS's access in ${s.name} too.`;
  const setupNeeded = !c && !setUp && s.fields.length > 0;
  const awaitingAdmin = !disabled && memberShared && isGoogle(provider) && !c && !setUp;
  const status = disabled ? 'Unavailable' : catalog === 'available' ? 'Available' : catalog === 'error' ? 'Needs administrator attention'
    : catalog === 'unavailable' || awaitingAdmin ? 'Awaiting administrator' : !c ? 'Not connected'
    : c.status === 'error' || c.status === 'revoked' ? 'Error' : ready ? 'Connected' : 'Not signed in yet';
  const color = disabled || status === 'Not connected' ? 'var(--surface0)' : status === 'Connected' || status === 'Available'
    ? tint('green').background : status === 'Error' || catalog === 'error' ? tint('red').background : tint('yellow').background;
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = { ...Object.fromEntries(s.fields.map((f) => [f.name, (values[f.name] ?? '').trim()])), ...(provider === 'coursera' ? { timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone } : {}) };
    if (!(await run(() => api(`/connections/${provider}`, { method: 'PUT', body }), `${s.name} saved`))) return;
    setValues({}); setOpen(false);
    if (!adminGoogle) await signIn?.();
  };
  return (
    <section className="card" aria-labelledby={`h-${provider}`}>
      <div className="w-row">
        <s.icon size={20} aria-hidden />
        <h3 id={`h-${provider}`} style={{ flex: 1, margin: 0, fontSize: 16 }}>{s.name}</h3>
        <span className="chip" style={{ background: color }}>{status}</span>
      </div>
      <span className="sub">{s.fills} <Link href={s.page.href}>{s.page.label} →</Link></span>
      {catalog && <span className="sub">{catalog === 'available' ? 'Ready to use. No account or key needed.' : 'Ask the LifeOS administrator to set up this catalog.'}</span>}
      {disabled && <span className="sub">{provider === 'googlehealth' ? 'Waiting for public-app verification. Manual and phone health tracking still work.' : 'This local-network connection is available on your private installation, not the hosted site.'}</span>}
      {awaitingAdmin && <span className="sub">Sign in when the administrator has configured Google. You do not need your own developer credentials.</span>}
      {managed && provider === 'steam' && !c && <span className="sub">Requires your personal key</span>}
      {ready && !disabled && <span className="sub">{c.url && provider !== 'github' && `${c.url} · `}last synced {synced(c.lastSyncAt)}</span>}
      {!disabled && c?.lastError && <span role="status" style={{ color: 'var(--red-text)' }}>{c.lastError}</span>}
      {provider === 'youtube' && ready && !disabled && <PlaylistPicker connection={c} off={off} run={run} />}
      <div className="w-row">
        {!disabled && signIn && (!ready || c.status === 'error' || c.status === 'revoked') && (
          <button className={c ? 'btn p' : 'btn'} disabled={off || awaitingAdmin} aria-expanded={setupNeeded && canSetUp ? open : undefined} onClick={() => (setupNeeded && canSetUp ? setOpen(!open) : void signIn())}><LogIn size={14} /> {adminGoogle && setupNeeded ? `Set up ${s.name}` : `Sign in with ${s.name}`}</button>
        )}
        {!signIn && !c && canSetUp && !catalog && <button className="btn" disabled={off} aria-expanded={open} onClick={() => setOpen(!open)}><KeyRound size={14} /> Connect</button>}
        {ready && !disabled && <button className="btn" disabled={off} onClick={() => void run(() => api(`/connections/${provider}/sync`, { method: 'POST' }), `${s.name} checked`)}><RefreshCw size={14} /> Sync now</button>}
        {!disabled && provider === 'github' && c?.url && <a className="btn g" href={c.url} target="_blank" rel="noreferrer noopener">Choose repos <ExternalLink size={12} /></a>}
        {c && canSetUp && s.fields.length > 0 && <button className="btn g" disabled={off} aria-expanded={open} onClick={() => setOpen(!open)}><KeyRound size={14} /> Replace the {s.fields[0]!.name === 'url' && s.fields.length === 1 ? 'link' : 'key'}</button>}
        {c && <button className="btn g" disabled={off} onClick={() => void run(() => api(`/connections/${provider}`, { method: 'DELETE' }), disconnectMessage)}><Unplug size={14} /> {disconnectLabel}</button>}
      </div>
      {open && canSetUp && (
        <form onSubmit={save} aria-label={c ? `Replace ${s.name} key` : `Connect ${s.name}`} className="conn-form">
          <div className="sub conn-help">{s.help}</div>
          {s.fields.map((f) => (
            <label key={f.name} className="field-row">{f.label}
              <input className="field" required type={SECRET.has(f.name) ? 'password' : 'text'} autoComplete="off" value={values[f.name] ?? ''} onChange={(e) => setValues((v) => ({ ...v, [f.name]: e.target.value }))} placeholder={f.placeholder} />
            </label>
          ))}
          <button className="btn p" style={{ alignSelf: 'flex-start' }} disabled={off}>{adminGoogle ? 'Save setup' : signIn ? 'Save and sign in' : 'Save'}</button>
        </form>
      )}
    </section>
  );
}

function PlaylistPicker({ connection: c, off, run }: { connection: Connection; off: boolean; run: (request: () => Promise<unknown>, done: string) => Promise<boolean> }) {
  const [lists, setLists] = useState<Playlist[] | null>(null);
  const [problem, setProblem] = useState('');
  useEffect(() => { api<{ playlists: Playlist[] }>('/connections/youtube/playlists').then((r) => setLists(r.playlists), (e) => setProblem(e.message)); }, []);
  if (problem) return c.lastError?.includes(problem) ? null : <span role="status" style={{ color: 'var(--red-text)' }}>{problem}</span>;
  if (!lists) return <span className="sub">Reading your playlists…</span>;
  return (
    <label className="field-row">YouTube playlist for Learning
      <select className="field" disabled={off} value={c.playlistId ?? ''} onChange={(e) => { const playlistId = e.target.value || null; void run(() => api('/connections/youtube/playlist', { method: 'PUT', body: { playlistId } }), playlistId ? 'Playlist added to Learning' : 'No playlist is synced now'); }}>
        <option value="">None</option>
        {c.playlistId && !lists.some((p) => p.id === c.playlistId) && <option value={c.playlistId}>A playlist that is gone</option>}
        {lists.map((p) => <option key={p.id} value={p.id}>{p.title}{p.count != null ? ` (${p.count})` : ''}</option>)}
      </select>
    </label>
  );
}
