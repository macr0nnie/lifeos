'use client';

import { useState } from 'react';
import { api } from '@/lib/client-api';

export default function PairMobile() {
  const [pair, setPair] = useState<{ code: string; expiresAt: string }>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function generate() {
    setBusy(true); setError(''); setPair(undefined);
    try { setPair(await api('/mobile/pair-code', { method: 'POST', idempotent: false })); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not generate a code'); }
    finally { setBusy(false); }
  }
  return <section>
    <h1>Connect Android</h1>
    <p>The Android app connects to the same private LifeOS HTTPS address you use here. Generate a one-time code only when you are ready to connect your phone.</p>
    <button className="btn primary" disabled={busy} onClick={generate}>{busy ? 'Generating…' : 'Generate pairing code'}</button>
    {error && <p role="alert">{error}</p>}
    {pair && <div>
      <p>Expires at {new Date(pair.expiresAt).toLocaleTimeString()}. Do not share this code; it works only once.</p>
      <label htmlFor="pair-code">Pairing code</label>
      <input id="pair-code" readOnly value={pair.code} spellCheck={false} onFocus={e => e.target.select()} style={{ width: '100%' }} />
      <p>Copy into your Android LifeOS app, then close this page. To disconnect a lost phone, use “Sign out on every device” in LifeOS.</p>
    </div>}
  </section>;
}
