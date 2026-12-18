'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Leaf, LogOut, SunMoon } from 'lucide-react';
import { api } from '@/lib/client-api';
import { NAV } from '@/lib/nav';

export function Sidebar({ name }: { name: string }) {
  const path = usePathname();
  const router = useRouter();

  function toggleTheme() {
    const next = document.documentElement.dataset.theme === 'latte' ? 'mocha' : 'latte';
    document.documentElement.dataset.theme = next;
    localStorage.setItem('lifeos-theme', next);
  }

  async function signOut() {
    await api('/auth/logout', { method: 'POST' });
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
        <button className="btn g i" onClick={toggleTheme} aria-label="Switch light or dark"><SunMoon size={15} /></button>
        <button className="btn g i" onClick={signOut} aria-label="Sign out"><LogOut size={15} /></button>
      </div>
    </aside>
  );
}
