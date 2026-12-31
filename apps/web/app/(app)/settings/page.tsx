import Link from 'next/link';
import { AppearancePanel } from './AppearancePanel';
import './settings.css';

export default function SettingsPage() {
  return (
    <div className="page settings-page">
      <header><h1>Settings</h1><p className="sub">Make LifeOS feel like your space.</p></header>
      <nav className="settings-links" aria-label="Settings sections">
        <a className="btn" href="#appearance">Appearance</a>
        <Link className="btn" href="/settings/pages">Pages</Link>
        <Link className="btn" href="/settings/account">Your account</Link>
        <Link className="btn" href="/settings/connections">Connections</Link>
      </nav>
      <AppearancePanel />
    </div>
  );
}
