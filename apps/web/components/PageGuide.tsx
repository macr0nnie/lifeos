'use client';
import { usePathname } from 'next/navigation';
import { useAppSettings } from '@/lib/app-settings';
import { GUIDES, hideGuide, useSeenGuides } from '@/lib/guides';
import { NAV } from '@/lib/nav';

/** What the page is for and how to start, until it is closed. */
export function PageGuide() {
  const { app } = useAppSettings();
  const path = usePathname();
  const seen = useSeenGuides();
  const id = NAV.flatMap((s) => s.items).find((i) => i.href === path)?.id;
  const guide = id && GUIDES[id];
  if (!app.plain || !guide || !seen || seen.includes(id)) return null;
  return (
    <aside className="guide" aria-label="How this page works">
      <div><b>{guide.about}</b><ul>{guide.tips.map((t) => <li key={t}>{t}</li>)}</ul></div>
      <button className="btn sm" onClick={() => hideGuide(id)}>Got it</button>
    </aside>
  );
}
