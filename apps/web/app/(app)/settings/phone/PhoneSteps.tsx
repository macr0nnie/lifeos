'use client';
import { useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { Copy } from 'lucide-react';
import { encode } from 'uqr';

const never = () => () => {};

function QrCode({ text }: { text: string }) {
  const { data, size } = encode(text, { border: 3 });
  const squares = data.flatMap((row, y) => row.map((on, x) => (on ? `M${x} ${y}h1v1h-1z` : ''))).join('');
  return <svg className="phone-qr" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`QR code for ${text}`} shapeRendering="crispEdges"><path d={squares} /></svg>;
}

export function PhoneSteps() {
  const address = useSyncExternalStore(never, () => window.location.origin, () => '');
  const [note, setNote] = useState('');
  const url = address ? new URL(address) : null;
  const copy = () => void navigator.clipboard.writeText(address).then(() => setNote('Address copied'), () => setNote('Select the address and copy it by hand'));
  const signIn = <li>Open LifeOS from the new icon and sign in.</li>;

  if (url && url.protocol !== 'https:') {
    return <section className="card"><h2 className="set-title">This address won’t work on a phone</h2><span>A phone can only add LifeOS from an address that starts with https://, and you have {address} open. Ask the person who runs this LifeOS for its https:// address, open it here and come back to this page.</span></section>;
  }
  return (
    <>
      <section className="card phone-open" aria-labelledby="h-open">
        {url ? <QrCode text={address} /> : <span className="phone-qr" />}
        <div className="stack">
          <h2 id="h-open" className="set-title">First, open LifeOS on your phone</h2>
          {url?.hostname.endsWith('.ts.net') && <span>Turn on Tailscale on the phone. This LifeOS can’t be opened without it.</span>}
          <span>Point the phone’s camera at this code and tap the link, or type the address into Chrome on Android or Safari on an iPhone.</span>
          <div className="w-row">
            <input className="field" style={{ flex: 1, minWidth: 0 }} readOnly aria-label="LifeOS address" value={address} onFocus={(e) => e.target.select()} />
            <button className="btn" onClick={copy}><Copy size={14} /> Copy</button>
          </div>
          <span className="sub" aria-live="polite">{note}</span>
        </div>
      </section>
      <div className="sheets"><div className="sheet" data-cols="2">
        <section className="card" aria-labelledby="h-android">
          <h2 id="h-android" className="set-title">Android, in Chrome</h2>
          <ol className="phone-steps">
            <li>Tap the three dots (⋮) at the top right.</li>
            <li>Tap <b>Install and create shortcut</b>. On some phones it says <b>Add to home screen</b>.</li>
            <li>Tap <b>Install</b>.</li>
            {signIn}
          </ol>
        </section>
        <section className="card" aria-labelledby="h-iphone">
          <h2 id="h-iphone" className="set-title">iPhone, in Safari</h2>
          <ol className="phone-steps">
            <li>Tap <b>Share</b>, the square with an arrow pointing up. If you don’t see it, open the menu beside the address first.</li>
            <li>Scroll down and tap <b>Add to Home Screen</b>.</li>
            <li>If you see <b>Open as Web App</b>, leave it on. Tap <b>Add</b>.</li>
            {signIn}
          </ol>
        </section>
      </div></div>
      <section className="card" aria-labelledby="h-know">
        <h2 id="h-know" className="set-title">Good to know</h2>
        <span>It is the same LifeOS with the same things in it, and it updates by itself. It needs an internet connection.</span>
        <span>If you sign in with a passkey and the phone doesn’t offer it, <Link href="/settings/account">add a password in Your account</Link> on this device, then use that on the phone.</span>
      </section>
    </>
  );
}
