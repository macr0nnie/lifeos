'use client';
import { createElement, useDeferredValue, useMemo, useRef } from 'react';
import { isHomeWidget, widgetOf, WIDGETS, type HomeLayout } from '@lifeos/shared';
import { KeysOff } from '@/components/Keys';
import type { LibraryEntry } from './Gallery';
import { WidgetGuard } from './WidgetGuard';
import { LIBRARY, viewOf, type Home } from './Widgets';

type Item = HomeLayout['items'][number];

/** A second copy leaves the keyboard shortcuts to the first one. */
export const isCopy = (shown: Item[], item: Item) => shown.find((i) => widgetOf(i.id) === widgetOf(item.id)) !== item;

/** One of Home's widgets, working, on Home or on another page. */
export function HomeWidget({ item, home, copy }: { item: Item; home: Home; copy: boolean }) {
  const View = viewOf(item);
  if (!View) return null;
  return <OpenOnClick><KeysOff value={copy}><WidgetGuard>{TAPPED.has(widgetOf(item.id)!.id) ? createElement(View, { home }) : <Later View={View} home={home} />}</WidgetGuard></KeysOff></OpenOnClick>;
}

/** Home's widgets for the library, drawn with your own data. Empty until that is there. */
export function useHomeLibrary(home: Home | null, open: boolean): LibraryEntry[] {
  return useMemo(() => (!open ? [] : WIDGETS.map((w) => {
    const { topic, about, styles } = LIBRARY[w.id];
    return { id: w.id, title: w.title, topic, about, styles: styles.map(({ View, ...s }) => ({ ...s, node: home ? <div className="home w-open"><View home={home} /></div> : null })) };
  })), [home, open]);
}
export { isHomeWidget };

// These answer a tap at once. The others are drawn after them, so a tick never waits for the whole page.
const TAPPED = new Set(['plan', 'habits', 'priorities', 'water', 'mood', 'sleep', 'training']);
function Later({ View, home }: { View: React.ComponentType<{ home: Home }>; home: Home }) {
  const later = useDeferredValue(home);
  return useMemo(() => <View home={later} />, [View, later]);
}

// A click on an empty part of a card follows the row's own link, else the card's. Buttons, fields and the timeline keep their own clicks.
function OpenOnClick({ children }: { children: React.ReactNode }) {
  const typing = useRef(false);
  return (
    <div className="w-open"
      // Clicking away from a field only finishes typing.
      onPointerDown={() => { typing.current = !!document.activeElement?.matches('input'); }}
      onClick={(e) => {
        const at = e.target as HTMLElement;
        if (typing.current || at.closest('a, button, input, label, form, .plan-scroll, .water-settings, .picks, .home-head, .night, dialog') || getSelection()?.toString()) return;
        const link = at.closest('.w-row')?.querySelector('a') ?? e.currentTarget.querySelector<HTMLAnchorElement>('.w-head a');
        link?.click();
      }}>
      {children}
    </div>
  );
}

