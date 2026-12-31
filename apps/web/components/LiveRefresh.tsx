'use client';
import { useEffect, useRef } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import type { Changes } from '@lifeos/shared';
import { api, saves, SYNC_EVENT, SYNC_PATH } from '@/lib/client-api';
import { forgetKept, keepShown } from '@/lib/kept';
import { clearHistory, getToast } from '@/lib/undo';
import { typing } from './UndoBar';

const EVERY_MS = 10_000;
const CLICK_GAP = 5_000;
const SYNC_TAKES = 3_000; // about; anything slower is seen by the next check
const MENU_MS = 60_000;
const OPEN = 'dialog[open], :popover-open, [role="dialog"], [aria-haspopup][aria-expanded="true"], .quick-event, main.content :is(.panel[data-open], .card.details)';

// Shows what was saved on another device: loads the page again when the server has saves this one did not make.
// Opening LifeOS, a click or coming back also syncs the connected services in the background.
// `loaded` is the server's count when the page was loaded; the layout remounts the page when it changes.
export function LiveRefresh({ loaded: { boot, count } }: { loaded: Changes }) {
  const router = useRouter();
  const path = usePathname();
  const shownPath = useRef(path);
  const asked = useRef(0);
  useEffect(() => {
    if (shownPath.current !== path) forgetKept(); // another page starts on its first view, as always
    shownPath.current = path;
  }, [path]);
  useEffect(() => {
    const own = saves.done;
    const typed = new Set<HTMLElement>();
    let pressed = false;
    let pressedAt = 0;
    let soon: ReturnType<typeof setTimeout> | undefined;
    const hasText = (el: Element | null) => typing(el) && !(el instanceof HTMLSelectElement) && !!((el as HTMLInputElement).value || el!.textContent);
    // Loading again would drop text or a Home layout that is not saved yet, an Undo button or a drag. It waits for the next check.
    // The same for a menu or panel you just opened, but one left open doesn't hold it up for long.
    const reading = () => Date.now() - pressedAt < MENU_MS && !!document.querySelector(OPEN);
    const busy = () => pressed || reading() || new URLSearchParams(location.search).has('customize') || saves.running > 0 || !!getToast() || hasText(document.activeElement) || [...typed].some((el) => el.isConnected && hasText(el));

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
    const press = (e: Event) => { pressed = e.type === 'pointerdown'; pressedAt = Date.now(); };
    const sync = () => {
      if (document.visibilityState !== 'visible' || Date.now() - asked.current < CLICK_GAP) return;
      if (asked.current) window.dispatchEvent(new Event(SYNC_EVENT)); // a page that just opened has only now looked
      asked.current = Date.now();
      void api(SYNC_PATH, { method: 'POST', idempotent: false }).catch(() => undefined);
      clearTimeout(soon);
      soon = setTimeout(() => void check(), SYNC_TAKES);
    };

    if (!asked.current) sync();
    const timer = setInterval(() => void check(), EVERY_MS);
    const presses = ['pointerdown', 'pointerup', 'pointercancel'];
    document.addEventListener('visibilitychange', check);
    document.addEventListener('visibilitychange', sync);
    window.addEventListener('focus', sync);
    window.addEventListener('click', sync, true);
    document.addEventListener('input', onInput);
    presses.forEach((p) => window.addEventListener(p, press));
    return () => {
      clearInterval(timer);
      clearTimeout(soon);
      document.removeEventListener('visibilitychange', check);
      document.removeEventListener('visibilitychange', sync);
      window.removeEventListener('focus', sync);
      window.removeEventListener('click', sync, true);
      document.removeEventListener('input', onInput);
      presses.forEach((p) => window.removeEventListener(p, press));
    };
  }, [boot, count, router]);
  return null;
}
