'use client';
import { useSyncExternalStore } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Leaf, LogOut, MonitorX } from 'lucide-react';
import { api } from '@/lib/client-api';
import { NAV } from '@/lib/nav';

// "System" follows the device: Latte when it is light, Mocha when it is dark.
const THEMES = [['system', 'System'], ['latte', 'Latte · light'], ['frappe', 'Frappé'], ['macchiato', 'Macchiato'], ['mocha', 'Mocha']] as const;
const KEY = 'lifeos-theme';
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
function setTheme(theme: string) {
  if (theme === 'system') localStorage.removeItem(KEY);
  else localStorage.setItem(KEY, theme);
  document.documentElement.dataset.theme = theme !== 'system' ? theme : matchMedia('(prefers-color-scheme: light)').matches ? 'latte' : 'mocha';
  listeners.forEach((l) => l());
}

export function Sidebar({ name }: { name: string }) {
  const path = usePathname();
  const router = useRouter();
  const theme = useSyncExternalStore(subscribe, () => localStorage.getItem(KEY) ?? 'system', () => 'system');

  async function signOut(everywhere = false) {
    await api(everywhere ? '/auth/logout-all' : '/auth/logout', { method: 'POST' });
    router.replace('/login');
  }

  return (
    <aside className="side" aria-label="Pages">
      <div className="brand"><i><Leaf size={16} /></i>LifeOS</div>
      {NAV.map(({ section, items }) => (
        <nav key={section} aria-label={section}>
          <div className="grp lab">{section}</div>
          <div className="nav">
            {items.map(({ href, label, icon: Icon }) => (
              <Link key={href} href={href} aria-current={path === href ? 'page' : undefined}>
                <Icon size={16} /> {label}
              </Link>
            ))}
          </div>
        </nav>
      ))}
      <div className="side-foot">
        <span style={{ flex: 1, color: 'var(--subtext1)' }}>{name}</span>
        <label><span className="sr-only">Theme</span>
          <select className="field theme-pick" value={theme} onChange={(e) => setTheme(e.target.value)}>
            {THEMES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
        <button className="btn g i" onClick={() => void signOut(true)} aria-label="Sign out on every device" title="Sign out on every device"><MonitorX size={15} /></button>
        <button className="btn g i" onClick={() => void signOut()} aria-label="Sign out"><LogOut size={15} /></button>
      </div>
    </aside>
  );
}
