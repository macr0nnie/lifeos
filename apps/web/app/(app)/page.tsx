import { APP_DEFAULTS, BREAKPOINTS, CALENDAR_DEFAULTS, defaultLayout, type Preferences, type Project, type Task } from '@lifeos/shared';
import { get } from '@/lib/server-api';
import type { HabitsData } from './habits/HabitsApp';
import { HomeApp } from './HomeApp';
import type { Layouts, SavedLayout } from './layouts';
import './home.css';

export default async function HomePage() {
  // The server's date only sets how far back habit history goes, as on the Habits page.
  const [t, p, h, prefs, ...layouts] = await Promise.all([
    get<{ tasks: Task[] }>('/tasks'),
    get<{ projects: Project[] }>('/projects'),
    get<HabitsData>(`/habits?today=${new Date().toISOString().slice(0, 10)}`),
    get<Preferences>('/preferences'),
    ...BREAKPOINTS.map((b) => get<SavedLayout>(`/home/layout?breakpoint=${b}`)),
  ]);
  const saved = Object.fromEntries(BREAKPOINTS.map((b, i) => [b, layouts[i]!.body ?? { layout: defaultLayout(), version: 0 }])) as Layouts;
  return (
    <HomeApp initialTasks={t.body?.tasks ?? []} projects={p.body?.projects ?? []} habitsData={h.body}
      initialLayouts={saved} initialPrefs={prefs.body ?? { waterHabitId: null, waterBottleMl: 500, calendar: CALENDAR_DEFAULTS, app: APP_DEFAULTS }} />
  );
}
