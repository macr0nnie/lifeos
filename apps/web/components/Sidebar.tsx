'use client';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ChevronUp, Leaf, LogOut, Menu, MonitorX, UserRound, UsersRound } from 'lucide-react';
import { backupAge, type BackupStatus } from '@lifeos/shared';
import { api } from '@/lib/client-api';
import { NAV, PHONE_TABS } from '@/lib/nav';

// "System" follows the device: Latte when it is light, Mocha when it is dark.
const THEMES = [['system', 'System'], ['latte', 'Latte · light'], ['frappe', 'Frappé'], ['macchiato', 'Macchiato'], ['mocha', 'Mocha']] as const;
const OTHER_PAGES: Record<string, string> = { '/settings/account': 'Your account', '/settings/people': 'People' };
const KEY = 'lifeos-theme';
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
function setTheme(theme: string) {
  if (theme === 'system') localStorage.removeItem(KEY);
  else localStorage.setItem(KEY, theme);
  document.documentElement.dataset.theme = theme !== 'system' ? theme : matchMedia('(prefers-color-scheme: light)').matches ? 'latte' : 'mocha';
  listeners.forEach((l) => l());
}

export function Sidebar({ name, isOwner, backup }: { name: string; isOwner: boolean; backup: BackupStatus | null }) {
  const path = usePathname();
  const router = useRouter();
  const theme = useSyncExternalStore(subscribe, () => localStorage.getItem(KEY) ?? 'system', () => 'system');
  const [open, setOpen] = useState(false);
  const [more, setMore] = useState(false);
  const menu = useRef<HTMLDivElement>(null);

  // The menu closes on Escape or a click anywhere else.
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !menu.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', close);
    document.addEventListener('pointerdown', close);
    return () => { document.removeEventListener('keydown', close); document.removeEventListener('pointerdown', close); };
  }, [open]);

  // On a phone the page list covers the page.
  useEffect(() => {
    if (!more) return;
    const close = (e: KeyboardEvent) => { if (e.key === 'Escape') setMore(false); };
    document.addEventListener('keydown', close);
    return () => document.removeEventListener('keydown', close);
  }, [more]);

  async function signOut(everywhere = false) {
    if (everywhere && !window.confirm('Sign out on every device, this one included?')) return;
    await api(everywhere ? '/auth/logout-all' : '/auth/logout', { method: 'POST' });
    router.replace('/login');
  }

  const page = NAV.flatMap((s) => s.items).find((i) => i.href === path)?.label ?? OTHER_PAGES[path];
  return (
    <>
    <title>{page ? `${page} · LifeOS` : 'LifeOS'}</title>
    <aside id="pages" className="side" aria-label="Pages" data-open={more || undefined}>
      <div className="brand"><i><Leaf size={16} /></i>LifeOS</div>
      {NAV.map(({ section, items }) => (
        <nav key={section} aria-label={section}>
          <div className="grp lab">{section}</div>
          <div className="nav">
            {items.map(({ href, label, icon: Icon }) => (
              <Link key={href} href={href} aria-current={path === href ? 'page' : undefined} onClick={() => setMore(false)}>
                <Icon size={16} /> {label}
              </Link>
            ))}
          </div>
        </nav>
      ))}
      <div className="side-foot" ref={menu}>
        {open && (
          <div className="account-menu" role="group" aria-label="Account">
            <label className="field-row">Theme
              <select className="field" value={theme} onChange={(e) => setTheme(e.target.value)}>
                {THEMES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
              </select>
            </label>
            {backup?.on && <p className="account-backup">Last backup: {backupAge(backup.days)}{backup.days !== null && (backup.copied ? ', with an encrypted copy elsewhere' : ', only on the computer running LifeOS')}</p>}
            <hr />
            <Link className="menu-item" style={{ textDecoration: 'none' }} href="/settings/account" onClick={() => { setOpen(false); setMore(false); }}><UserRound size={15} /> Your account</Link>
            {isOwner && <Link className="menu-item" style={{ textDecoration: 'none' }} href="/settings/people" onClick={() => { setOpen(false); setMore(false); }}><UsersRound size={15} /> People</Link>}
            <button className="menu-item" onClick={() => void signOut()}><LogOut size={15} /> Sign out</button>
            <button className="menu-item bad" onClick={() => void signOut(true)}><MonitorX size={15} /> Sign out on every device…</button>
          </div>
        )}
        <button className="account" aria-expanded={open} aria-label={`Account: ${name}`} onClick={() => setOpen(!open)}>
          <span className="avatar" aria-hidden>{name.slice(0, 1).toUpperCase()}</span>
          <span className="who">{name}</span>
          <ChevronUp size={15} aria-hidden style={{ transform: open ? undefined : 'rotate(180deg)' }} />
        </button>
      </div>
    </aside>
    <nav className="tabbar" aria-label="Main pages">
      {NAV.flatMap((s) => s.items).filter((i) => PHONE_TABS.includes(i.href)).map(({ href, label, icon: Icon }) => (
        <Link key={href} href={href} aria-current={path === href && !more ? 'page' : undefined} onClick={() => setMore(false)}><Icon size={20} aria-hidden />{label}</Link>
      ))}
      <button aria-expanded={more} aria-controls="pages" onClick={() => setMore(!more)}><Menu size={20} aria-hidden />More</button>
    </nav>
    </>
  );
}
