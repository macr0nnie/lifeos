'use client';
import { useRef, useState } from 'react';
import { greeting, LEVEL_XP, widgetOf } from '@lifeos/shared';
import { Customize } from './Customize';
import { HomeWidget, isCopy, useHomeLibrary } from './HomeWidget';
import { CustomizeLink, useBreakpoint, useCustomizing, type Layouts } from './layouts';
import { Ring } from './Ring';
import { useHome, type HomeStart } from './useHome';
import { WidgetGrid } from './WidgetGrid';
import { Roll } from '@/components/Roll';
import { Skeleton } from '@/components/Skeleton';
import { Toast, type Notice } from '@/components/Toast';

interface Props extends HomeStart { initialLayouts: Layouts }

export function HomeApp({ initialLayouts, ...start }: Props) {
  const bp = useBreakpoint();
  const { customizing, switchTo, exit } = useCustomizing();
  const [layouts, setLayouts] = useState(initialLayouts);
  const [notice, setNotice] = useState<Notice>('');
  const xpChip = useRef<HTMLDivElement>(null);
  const store = useHome({ ...start, setNotice, xpChip });
  const library = useHomeLibrary(store?.home ?? null, customizing !== null);
  if (!store || !bp) return <Skeleton />;
  const { home, slipped, bringToToday } = store;
  const { today, xp } = home;

  if (customizing) return <div className="page home"><Customize page="home" title="Home" library={library} bp={customizing} layouts={layouts} onSwitch={switchTo} onSaved={setLayouts} onExit={exit} /></div>;

  const head = (
    <header className="home-head">
      <div>
        <h1>{greeting(new Date().getHours())}</h1>
        <span>{new Date(`${today}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</span>
      </div>
      {slipped.length > 0 && (
        <div className="slipped"><span>{slipped.length} {slipped.length === 1 ? 'task' : 'tasks'} left from earlier days</span><button className="btn p" onClick={() => void bringToToday()}>Bring to today</button></div>
      )}
      {/* Its room is kept while it loads, so the page below doesn't jump. */}
      <div className="xp-chip" ref={xpChip} title={`The ring fills at ${LEVEL_XP} XP`} style={xp ? undefined : { visibility: 'hidden' }}>
        <Ring part={Math.min(1, (xp?.today ?? 0) / LEVEL_XP)} color="var(--yellow)" size={34} />
        <span><Roll value={xp?.today ?? 0} /> XP today</span>
      </div>
      <CustomizeLink />
    </header>
  );
  const { layout } = layouts[bp];
  const shown = layout.items.filter((i) => !i.hidden);
  const planFirst = !!shown[0] && widgetOf(shown[0].id)?.id === 'plan';
  return (
    <div className="page home">
      {!planFirst && head}
      <WidgetGrid layout={layout} render={(item) => <HomeWidget item={item} home={planFirst && item === shown[0] ? { ...home, head } : home} copy={isCopy(shown, item)} />} />
      <Toast notice={notice} onClose={() => setNotice('')} />
    </div>
  );
}
