'use client';
import { useEffect, useRef } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import type { Changes } from '@lifeos/shared';
import { api, saves } from '@/lib/client-api';
import { forgetKept, keepShown } from '@/lib/kept';
import { clearHistory, getToast } from '@/lib/undo';
import { typing } from './UndoBar';

const EVERY_MS = 10_000;

// Shows what was saved on another device: loads the page again when the server has saves this one did not make.
// `loaded` is the server's count when the page was loaded; the layout remounts the page when it changes.
export function LiveRefresh({ loaded: { boot, count } }: { loaded: Changes }) {
  const router = useRouter();
  const path = usePathname();
  const shownPath = useRef(path);
  useEffect(() => {
    if (shownPath.current !== path) forgetKept(); // another page starts on its first view, as always
    shownPath.current = path;
  }, [path]);
  useEffect(() => {
    const own = saves.done;
    const typed = new Set<HTMLElement>();
    let pressed = false;
    const hasText = (el: Element | null) => typing(el) && !(el instanceof HTMLSelectElement) && !!((el as HTMLInputElement).value || el!.textContent);
    // Loading again would drop text or a Home layout that is not saved yet, an Undo button or a drag. It waits for the next check.
    const busy = () => pressed || new URLSearchParams(location.search).has('customize') || saves.running > 0 || !!getToast() || hasText(document.activeElement) || [...typed].some((el) => el.isConnected && hasText(el));

    const check = async () => {
      if (document.visibilityState !== 'visible' || busy()) return;
      const before = saves.done;
      const now = await api<Changes>('/changes').catch(() => null);
      if (!now || before !== saves.done || busy()) return;
      if (now.boot === boot && now.count - (saves.done - own) <= count) return;
      await clearHistory(); // its steps belong to the page that is about to go
      // Pages that load in the browser are empty for a moment; keep their height so the scroll position stays.
      const main = document.querySelector<HTMLElement>('main.content');
      if (main) {
        main.style.minHeight = `${main.offsetHeight}px`;
        setTimeout(() => { main.style.minHeight = ''; }, 3000);
      }
      keepShown();
      router.refresh();
    };
    const onInput = (e: Event) => { if (typing(e.target)) typed.add(e.target as HTMLElement); };
    const press = (e: Event) => { pressed = e.type === 'pointerdown'; };

    const timer = setInterval(() => void check(), EVERY_MS);
    const presses = ['pointerdown', 'pointerup', 'pointercancel'];
    document.addEventListener('visibilitychange', check);
    document.addEventListener('input', onInput);
    presses.forEach((p) => window.addEventListener(p, press));
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
      document.removeEventListener('input', onInput);
      presses.forEach((p) => window.removeEventListener(p, press));
    };
  }, [boot, count, router]);
  return null;
}
