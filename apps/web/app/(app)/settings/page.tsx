import Link from 'next/link';
import { AppearancePanel } from './AppearancePanel';
import { siteName } from './site';
import './settings.css';

export default function SettingsPage() {
  const version = process.env.LIFEOS_VERSION;
  return (
    <div className="page settings-page">
      <header><h1>Settings</h1><p className="sub">Make LifeOS feel like your space.</p></header>
      <nav className="settings-links" aria-label="Settings sections">
        <a className="btn" href="#appearance">Appearance</a>
        <Link className="btn" href="/settings/pages">Pages</Link>
        <Link className="btn" href="/settings/account">Your account</Link>
        <Link className="btn" href="/settings/connections">Connections</Link>
        <Link className="btn" href="/settings/phone">On your phone</Link>
      </nav>
      <AppearancePanel />
      <p className="sub">
        {siteName(process.env)} site{version && <>, version <a href={`https://github.com/macr0nnie/lifeos/commit/${version}`}>{version.slice(0, 7)}</a></>}
      </p>
    </div>
  );
}
