'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ChevronUp, LogOut, Menu, MonitorX, Plug, ShieldCheck, Smartphone, UserRound, UsersRound } from 'lucide-react';
import { backupAge, type BackupStatus } from '@lifeos/shared';
import { api } from '@/lib/client-api';
import { useAppSettings } from '@/lib/app-settings';
import { NAV, navFor, phoneTabs } from '@/lib/nav';
import { Brand } from './Brand';
import { ThemePicker } from './ThemePicker';
import themeStyles from './ThemePicker.module.css';

const OTHER_PAGES: Record<string, string> = { '/settings/account': 'Your account', '/settings/people': 'People', '/settings/phone': 'LifeOS on your phone' };

export function Sidebar({ name, isOwner, backup }: { name: string; isOwner: boolean; backup: BackupStatus | null }) {
  const path = usePathname();
  const nav = navFor(useAppSettings().app, isOwner);
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [more, setMore] = useState(false);
  const [themeOpen, setThemeOpen] = useState(false);
  const toggleTheme = useCallback((next: boolean) => { setThemeOpen(next); if (next) setOpen(false); }, [setThemeOpen, setOpen]);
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
    const close = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented && !themeOpen) setMore(false); };
    document.addEventListener('keydown', close);
    return () => document.removeEventListener('keydown', close);
  }, [more, themeOpen]);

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
      <Brand />
      <div className="side-pages">
      {nav.map(({ section, items }) => (
        <nav key={section} aria-label={section}>
          <div className="grp lab">{section}</div>
          <div className="nav">
            {items.map(({ href, label, icon: Icon }) => (
              <Link key={href} href={href} aria-current={path === href ? 'page' : undefined} onClick={() => { setMore(false); setThemeOpen(false); }}>
                <Icon size={16} /> {label}
              </Link>
            ))}
          </div>
        </nav>
      ))}
      </div>
      <div className={`side-foot ${themeStyles.footer}`} ref={menu}>
        {open && (
          <div className="account-menu" role="group" aria-label="Account">
            {backup?.on && <p className="account-backup">Last backup: {backupAge(backup.days)}{backup.days !== null && (backup.copied ? ', with an encrypted copy elsewhere' : ', only on the computer running LifeOS')}</p>}
            {backup?.other && <p className="account-backup">Public LifeOS, copy here: {backupAge(backup.other.days)}</p>}
            {backup?.on && <hr />}
            <Link className="menu-item" style={{ textDecoration: 'none' }} href="/settings/account" onClick={() => { setOpen(false); setMore(false); }}><UserRound size={15} /> Your account</Link>
            <Link className="menu-item" style={{ textDecoration: 'none' }} href="/privacy"><ShieldCheck size={15} /> Your data and privacy</Link>
            {isOwner && <Link className="menu-item" style={{ textDecoration: 'none' }} href="/settings/people" onClick={() => { setOpen(false); setMore(false); }}><UsersRound size={15} /> People</Link>}
            <Link className="menu-item" style={{ textDecoration: 'none' }} href="/settings/phone" onClick={() => { setOpen(false); setMore(false); }}><Smartphone size={15} /> LifeOS on your phone</Link>
            <Link className="menu-item" href="/mobile/pair" onClick={() => { setOpen(false); setMore(false); }}><Plug size={15} /> Connect Android</Link>
            <button className="menu-item" onClick={() => void signOut()}><LogOut size={15} /> Sign out</button>
            <button className="menu-item bad" onClick={() => void signOut(true)}><MonitorX size={15} /> Sign out on every device…</button>
          </div>
        )}
        <div className={themeStyles.footerActions}>
          <button className="account" aria-expanded={open} aria-label={`Account: ${name}`} onClick={() => { setThemeOpen(false); setOpen(!open); }}>
            <span className="avatar" aria-hidden>{name.slice(0, 1).toUpperCase()}</span>
            <span className="who">{name}</span>
            <ChevronUp size={15} aria-hidden style={{ transform: open ? undefined : 'rotate(180deg)' }} />
          </button>
          <ThemePicker open={themeOpen} onOpenChange={toggleTheme}/>
        </div>
      </div>
    </aside>
    <nav className="tabbar" aria-label="Main pages">
      {phoneTabs(nav).map(({ href, label, icon: Icon }) => (
        <Link key={href} href={href} aria-current={path === href && !more ? 'page' : undefined} onClick={() => { setMore(false); setThemeOpen(false); }}><Icon size={20} aria-hidden />{label}</Link>
      ))}
      <button aria-expanded={more} aria-controls="pages" onClick={() => { setThemeOpen(false); setOpen(false); setMore(!more); }}><Menu size={20} aria-hidden />More</button>
    </nav>
    </>
  );
}
