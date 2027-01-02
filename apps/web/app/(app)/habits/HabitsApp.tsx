'use client';
import { useMemo, useState } from 'react';
import { Moon, Trash2 } from 'lucide-react';
import {
  habitsLook, habitTarget, isDone, isScheduled, parseHabit, round2, streak, type Habit, type HabitHistory, type HabitPatch, type IsoDate, type Streak,
} from '@lifeos/shared';
import { HABIT_IDEAS } from '@/lib/habit-ideas';
import { api } from '@/lib/client-api';
import { sendDraft } from '@/lib/draft';
import { record, removeLater, withoutDeleted } from '@/lib/undo';
import { HabitPanel, ThisWeek } from './HabitPanel';
import { CardsHead, HabitCards, HabitList, HabitWeek } from './Looks';
import { Tiles } from './Tiles';
import { Tracker } from './Tracker';
import { useAppSettings } from '@/lib/app-settings';
import { useOpen } from '@/lib/open';
import { showDate } from '@/lib/dates';
import { useToday } from '@/lib/today';
import { Toast } from '@/components/Toast';
import { PageWidgets } from '../PageWidgets';
import { CustomizeLink } from '../layouts';
import { Skeleton } from '@/components/Skeleton';
import { useKept } from '@/lib/kept';

const COLORS = ['green', 'lavender', 'sky', 'blue', 'peach', 'teal', 'pink', 'yellow', 'mauve'];
const key = (habitId: string, date: IsoDate) => `${habitId}|${date}`;

interface DayRow { habitId: string; date: IsoDate; value: number; stepsDone: boolean[] | null }
export interface HabitsData { habits: Habit[]; days: DayRow[]; restDays: IsoDate[] }

export interface HabitActions {
  open: (id: string | null) => void;
  setDay: (h: Habit, date: IsoDate, value: number, stepsDone?: boolean[] | null) => void;
  toggle: (h: Habit, date: IsoDate) => void;
  bump: (h: Habit, direction: 1 | -1) => void;
  toggleStep: (h: Habit, index: number) => void;
  update: (h: Habit, patch: HabitPatch) => void;
}

export interface HabitsView {
  today: IsoDate;
  habits: Habit[];
  rest: Set<IsoDate>;
  value: (habitId: string, date: IsoDate) => number;
  stepsDone: (habitId: string, date: IsoDate) => boolean[] | null;
  history: (habitId: string) => HabitHistory;
  streaks: Map<string, Streak>;
  selectedId: string | null;
  actions: HabitActions;
}

const TODAY = { tiles: Tiles, list: HabitList, week: HabitWeek, cards: HabitCards };

export function HabitsApp({ initial }: { initial: HabitsData }) {
  const look = habitsLook(useAppSettings().app);
  const today = useToday();
  const [allHabits, setHabits] = useState(initial.habits);
  const habits = useMemo(() => allHabits.filter((h) => !h.archivedAt), [allHabits]);
  const archived = allHabits.filter((h) => h.archivedAt);
  const [showArchived, setShowArchived] = useKept('habits.archived', false);
  const [days, setDays] = useState(() => new Map(initial.days.map((d) => [key(d.habitId, d.date), d])));
  const [rest, setRest] = useState(() => new Set(initial.restDays));
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [draft, setDraft] = useState('');

  async function load(day: IsoDate) {
    const res = await api<HabitsData>(`/habits?today=${day}`);
    setHabits(withoutDeleted(res.habits));
    setDays(new Map(res.days.map((d) => [key(d.habitId, d.date), d])));
    setRest(new Set(res.restDays));
  }

  const view = useMemo(() => {
    if (!today) return null;
    const history = (habitId: string): HabitHistory => ({
      values: new Map([...days.values()].filter((d) => d.habitId === habitId).map((d) => [d.date, d.value])),
      rest,
    });
    return {
      history,
      streaks: new Map(habits.map((h) => [h.id, streak(h, history(h.id), today)])),
      value: (habitId: string, date: IsoDate) => days.get(key(habitId, date))?.value ?? 0,
      stepsDone: (habitId: string, date: IsoDate) => days.get(key(habitId, date))?.stepsDone ?? null,
    };
  }, [today, habits, days, rest]);

  useOpen(!!today, setSelectedId);

  if (!today || !view) return <Skeleton />;

  // Show the change at once; if the server refuses it, say so and reload.
  async function save<T>(request: () => Promise<T>): Promise<T | undefined> {
    try {
      return await request();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'That did not save');
      await load(today!).catch(() => undefined);
    }
  }

  const writeDay = (h: Habit, date: IsoDate, value: number, stepsDone: boolean[] | null) => {
    setDays((m) => new Map(m).set(key(h.id, date), { habitId: h.id, date, value, stepsDone }));
    return save(async () => {
      const res = await api<{ xp: number }>(`/habits/${h.id}/days/${date}`, { method: 'PUT', body: { value, stepsDone, today } });
      if (res.xp) setNotice(`${h.name} · +${res.xp} XP`);
    });
  };
  const writeHabit = (h: Habit, patch: Parameters<HabitActions['update']>[1]) => {
    const { archived, ...fields } = patch;
    const archivedAt = archived ? new Date().toISOString() : null;
    setHabits((hs) => hs.map((x) => (x.id === h.id ? { ...x, ...fields, ...(archived !== undefined && { archivedAt }) } as Habit : x)));
    if (archived) setSelectedId(null);
    return save(() => api<Habit>(`/habits/${h.id}`, { method: 'PATCH', body: patch }).then((row) => { setHabits((hs) => hs.map((x) => (x.id === row.id ? row : x))); return true; }));
  };

  const actions: HabitActions = {
    open: setSelectedId,
    setDay: (h, date, value, stepsDone = null) => {
      const was = [view.value(h.id, date), view.stepsDone(h.id, date)] as const;
      void writeDay(h, date, value, stepsDone);
      record(`${h.name} ${date === today ? "today" : `on ${date}`}`, () => writeDay(h, date, was[0], was[1]), () => writeDay(h, date, value, stepsDone), { say: false });
    },
    toggle: (h, date) => {
      const done = isDone(h, view.value(h.id, date));
      if (h.kind === 'steps') actions.setDay(h, date, done ? 0 : habitTarget(h), h.steps!.map(() => !done));
      else actions.setDay(h, date, done ? 0 : habitTarget(h));
    },
    bump: (h, direction) => actions.setDay(h, today, Math.max(0, round2(view.value(h.id, today) + direction * (h.step ?? 1)))),
    toggleStep: (h, index) => {
      const steps = view.stepsDone(h.id, today) ?? h.steps!.map(() => false);
      const next = steps.map((on, i) => (i === index ? !on : on));
      actions.setDay(h, today, next.filter(Boolean).length, next);
    },
    update: (h, patch) => {
      const before = Object.fromEntries(Object.keys(patch).map((k) => [k, k === 'archived' ? !!h.archivedAt : (h[k as keyof Habit] ?? null)]));
      record(`${patch.archived === undefined ? 'Edit' : patch.archived ? 'Archive' : 'Unarchive'} ${h.name}`, () => writeHabit(h, before).then(() => load(today!)), () => writeHabit(h, patch), { id: h.id, saved: writeHabit(h, patch) });
    },
  };

  async function addHabit(e: React.FormEvent) {
    e.preventDefault();
    const { capped, ...parsed } = parseHabit(draft);
    if (!parsed.name) return;
    const body = { id: crypto.randomUUID(), color: COLORS[habits.length % COLORS.length], startDate: today, attribute: 'vitality', ...parsed };
    await sendDraft(draft, setDraft, async () => {
      const created = await save(() => api<Habit>('/habits', { method: 'POST', body }));
      if (!created) return;
      setHabits((hs) => [...hs, created]);
      if (capped) setNotice(`${created.name} is set to 7 times a week, which is the most`);
      return created;
    });
  }

  async function addIdea(idea: (typeof HABIT_IDEAS)[number]) {
    const created = await save(() => api<Habit>('/habits', { method: 'POST', body: { id: crypto.randomUUID(), ...idea, kind: 'check', schedule: 'daily', startDate: today } }));
    if (created) setHabits((hs) => [...hs, created]);
  }

  async function toggleRest() {
    const on = !rest.has(today!);
    setRest((r) => { const n = new Set(r); if (on) n.add(today!); else n.delete(today!); return n; });
    await save(() => (on ? api(`/rest-days/${today}`, { method: 'PUT', body: { today } }) : api(`/rest-days/${today}?today=${today}`, { method: 'DELETE' })));
  }

  const restToday = rest.has(today);
  const due = habits.filter((h) => h.schedule !== 'weekly' && isScheduled(h, today));
  const left = due.filter((h) => !isDone(h, view.value(h.id, today))).length;
  const Today = TODAY[look];
  const props: HabitsView = { today, habits, rest, selectedId, actions, ...view };

  return (
    <div className="split">
      <div className="split-main">
        <div className="sheets" data-look={look}>
        <PageWidgets page="habits" title="Habits" head={(
        <header className="page-top">
          <div>
            {look === 'cards' && <span className="sub">{showDate(today, { weekday: 'long', month: 'long', day: 'numeric' })}</span>}
            <h1>Habits</h1>
            <div className="sub">
              {restToday ? 'Rest day. Daily streaks are paused, nothing is missed.' : `${left} left for today. Weekly ones can wait for a day that suits you.`}
            </div>
          </div>
          <button className="btn" aria-pressed={restToday} onClick={() => void toggleRest()}>
            <Moon size={15} /> {restToday ? 'Resting today' : 'Take a rest day'}
          </button>
          <CustomizeLink />
          {look === 'cards' && <CardsHead done={due.length - left} due={due.length} />}
        </header>
        )} parts={{
          today: (
            <div className="part-rows">
              <div className={look === 'week' ? 'habit-cols' : undefined}>
                <Today {...props} draft={draft} setDraft={setDraft} onAdd={addHabit} onIdea={addIdea} />
                {look === 'week' && habits.length > 0 && <div className="sheets-room"><ThisWeek {...props} /></div>}
              </div>
              <HabitPanel {...props} />
            </div>
          ),
          tracker: habits.length > 0 && <Tracker {...props} ranges={look === 'list'} />,
          week: look !== 'week' && habits.length > 0 && <ThisWeek {...props} />,
          archived: archived.length > 0 && (
          <div>
            <button className="btn g sm" aria-expanded={showArchived} onClick={() => setShowArchived(!showArchived)}>{showArchived ? 'Hide' : 'Show'} {archived.length} archived</button>
            {showArchived && archived.map((h) => (
              <div key={h.id} className="w-row">
                <span className="w-title">{h.name}</span>
                <button className="btn g sm" aria-label={`Unarchive ${h.name}`} onClick={() => actions.update(h, { archived: false })}>Unarchive</button>
                <button className="btn g sm icon" aria-label={`Delete ${h.name} and its history`} title="Delete with its history" onClick={() => removeLater(`${h.name} and its history`, () => setHabits((hs) => hs.filter((x) => x.id !== h.id)), () => setHabits((hs) => [...hs.filter((x) => x.id !== h.id), h]), () => api(`/habits/${h.id}`, { method: 'DELETE' }), h.id)}><Trash2 size={14} /></button>
              </div>
            ))}
          </div>
        ),
        }} />
        </div>
      </div>
      <Toast notice={notice} onClose={() => setNotice('')} />
    </div>
  );
}
