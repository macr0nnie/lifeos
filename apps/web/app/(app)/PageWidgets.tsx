'use client';
import { memo, useEffect, useMemo, useState } from 'react';
import { isHomeWidget, localToday, partsOf, type HomeLayout, type PartId, type Preferences, type Project, type Task, type WidgetPage } from '@lifeos/shared';
import { api, saves } from '@/lib/client-api';

import { Toast, type Notice } from '@/components/Toast';
import { Customize } from './Customize';
import type { LibraryEntry, LibraryStyle } from './Gallery';
import type { HabitsData } from './habits/HabitsApp';
import { HomeWidget, isCopy, useHomeLibrary } from './HomeWidget';
import { useBreakpoint, useCustomizing, usePageLayouts } from './layouts';
import { useHome, type HomeStart } from './useHome';
import { WidgetGrid } from './WidgetGrid';
import { WidgetGuard } from './WidgetGuard';
import type { Home } from './Widgets';
import './home.css';

/** A part that can look different ways; the first style shows until someone picks another. */
interface Styled { styles: [LibraryStyle, ...LibraryStyle[]] }
type Part = React.ReactNode | Styled;
const stylesOf = (p: Part) => (p && typeof p === 'object' && 'styles' in p ? p.styles : null);

interface Props<P extends WidgetPage> {
  page: P;
  /** For a page about one thing, such as one project: its id. Each one then keeps its own layout. */
  of?: string;
  title: string;
  /** The page's header, which makes room for the Customize bar. Put a CustomizeLink in it. */
  head?: React.ReactNode;
  /** What each part of PAGE_WIDGETS shows. A part that is empty now takes no room. */
  parts: Record<PartId<P>, Part>;
  /** `cards` for separate cards instead of sheets, `paper` for parts written on one sheet of squared paper. */
  look?: 'cards' | 'paper';
}

/** The body of a page, made of parts that can be moved, resized, swapped and removed, with room for Home's widgets. */
export function PageWidgets<P extends WidgetPage>({ page, of, title, head, parts, look }: Props<P>) {
  const bp = useBreakpoint();
  const { customizing, switchTo, exit } = useCustomizing();
  const [layouts, setLayouts] = usePageLayouts(of ? `${page}:${of}` : page);
  const [home, setHome] = useState<Home | null>(null);
  const fromHome = useHomeLibrary(home, customizing !== null);
  const library = useMemo<LibraryEntry[]>(() => {
    if (customizing === null) return [];
    const partOf = (id: string) => parts[id.slice(page.length + 1) as PartId<P>];
    // A part with nothing in it waits until it has something, as on the page itself. On a page that is still empty they all show.
    const filled = partsOf(page).filter((w) => partOf(w.id));
    return [
      ...(filled.length ? filled : partsOf(page)).map((w) => ({
        id: w.id, title: w.title, topic: 'This page', about: '', once: true, styles: stylesOf(partOf(w.id)) ?? [{ id: 'own', name: '', node: partOf(w.id) as React.ReactNode }] as LibraryEntry['styles'],
      })),
      ...fromHome,
    ];
  }, [customizing, fromHome, page, parts]);
  if (!bp) return null;

  const { layout } = layouts[bp];
  const shown = layout.items.filter((i) => !i.hidden);
  const draw = (item: HomeLayout['items'][number]) => {
    if (isHomeWidget(item.id)) return <div className="home w-open">{home && <HomeWidget item={item} home={home} copy={isCopy(shown, item)} />}</div>;
    const [owner, id] = item.id.split(':')[0]!.split('.');
    const part: Part = owner === page ? parts[id as PartId<P>] : null;
    const styles = stylesOf(part);
    const node = styles ? (styles.find((s) => s.id === item.style) ?? styles[0]).node : part as React.ReactNode;
    return node && <WidgetGuard>{node}</WidgetGuard>;
  };
  return (
    <div className="page-widgets" data-kind={look}>
      {(customizing !== null || shown.some((i) => isHomeWidget(i.id))) && <HomeSource give={setHome} />}
      {customizing
        ? <Customize page={of ? `${page}:${of}` : page} title={title} library={library} bp={customizing} layouts={layouts} wideFrom={look === 'paper' ? 1100 : undefined} onSwitch={switchTo} onSaved={setLayouts} onExit={exit} />
        : <>{head}<WidgetGrid layout={layout} render={draw} /></>}
    </div>
  );
}

/** Loads what Home's widgets need. It draws nothing, so the page's own parts stay as they are when it comes. */
const HomeSource = memo(function HomeSource({ give }: { give: (home: Home) => void }) {
  const [start, setStart] = useState<HomeStart | null>(null);
  const [notice, setNotice] = useState<Notice>('');
  useEffect(() => {
    Promise.all([api<{ tasks: Task[] }>('/tasks'), api<{ projects: Project[] }>('/projects'), api<HabitsData>(`/habits?today=${localToday()}`), api<Preferences>('/preferences')])
      .then(([t, p, habitsData, initialPrefs]) => setStart({ initialTasks: t.tasks, projects: p.projects, habitsData, initialPrefs }), (e) => setNotice(e.message));
    // The page and these widgets each hold their own copy of your data, so after a save LiveRefresh loads both again.
    saves.shared = true;
    return () => { saves.shared = false; };
  }, []);
  return <>{start && <Loaded start={start} give={give} say={setNotice} />}<Toast notice={notice} onClose={() => setNotice('')} /></>;
});
function Loaded({ start, give, say }: { start: HomeStart; give: (home: Home) => void; say: (n: Notice) => void }) {
  const store = useHome({ ...start, setNotice: say });
  useEffect(() => { if (store) give(store.home); });
  return null;
}
