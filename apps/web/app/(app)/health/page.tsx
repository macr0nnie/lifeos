'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Pencil, Plus } from 'lucide-react';
import {
  type AnyTraining, addDays, bestHours, formatDuration, isDone, localToday, MOOD_TAGS, moodPatterns, parseDuration, round2, streak, trainingLabel, trainingWorkout, isWorkoutCheckin, workoutCheckinLabel,
  type Habit, type HabitPatch, type IsoDate, type Metric, type MetricKind, type MoodCheckin, type Preferences,  type WorkoutCheckin, type Workout,
} from '@lifeos/shared';
import { useAppSettings } from '@/lib/app-settings';
import { api } from '@/lib/client-api';
import { removeLater } from '@/lib/undo';
import type { HabitsData } from '../habits/HabitsApp';
import { GoogleHealth } from './GoogleHealth';
import { ExpandedHealth } from './ExpandedHealth';
import { ScreenTime } from './ScreenTime';
import { HealthHabits } from './HealthHabits';
import { Training } from './Training';
import { WorkoutCheckins } from './WorkoutCheckins';
import { GymPlans } from './GymPlans';
import '../life.css';
import './health.css';
import { useToday } from '@/lib/today';
import { Toast } from '@/components/Toast';

interface Data { workouts: Workout[]; moods: MoodCheckin[]; metrics: Metric[] }
const DAY = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const BLOCKS = ['0–3', '3–6', '6–9', '9–12', '12–15', '15–18', '18–21', '21–24'];
const short = (d: IsoDate) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' });
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const METRIC_UI: { kind: MetricKind; name: string; hint: string; parse: (s: string) => number | null; show: (v: number) => string; edit: (v: number) => string; low?: (v: number) => boolean; dots?: boolean }[] = [
  { kind: 'sleep_minutes', name: 'Sleep', hint: 'e.g. 7:20', parse: parseDuration, show: formatDuration, edit: formatDuration, low: (v) => v < 360 },
  { kind: 'steps', name: 'Steps', hint: 'steps', parse: (s) => (/^\d[\d,]*$/.test(s.trim()) ? Number(s.replace(/,/g, '')) : null), show: (v) => v.toLocaleString(), edit: String },
  { kind: 'resting_hr', name: 'Resting HR', hint: 'bpm', parse: (s) => (/^\d{2,3}$/.test(s.trim()) ? Number(s) : null), show: (v) => `${v} bpm`, edit: String, dots: true },
  { kind: 'screen_minutes', name: 'Screen time', hint: 'e.g. 3:15', parse: parseDuration, show: formatDuration, edit: formatDuration },
];

export default function HealthPage() {
  const today = useToday();
  const { app } = useAppSettings();
  const [data, setData] = useState<Data | null>(null);
  const [habits, setHabits] = useState<HabitsData | null>(null);
  const [prefs, setPrefs] = useState<Preferences | null>(null);
  const [editing, setEditing] = useState<MetricKind | null>(null);
  const [mood, setMood] = useState<{ energy: number; pleasant: number } | null>(null);
  const [tags, setTags] = useState<string[]>([]);
  const [notice, setNotice] = useState('');

  const loadData = useCallback(() => api<Data>(`/health-data?today=${localToday()}`).then(setData, (e) => setNotice(e.message)), []);
  useEffect(() => {
    const day = localToday();
    void loadData();
    api<HabitsData>(`/habits?today=${day}`).then(setHabits, () => undefined);
    api<Preferences>('/preferences').then(setPrefs, () => undefined);
  }, [loadData]);
  if (!today || !data) return null;

  async function run(request: () => Promise<void>) {
    try { await request(); } catch (e) { setNotice(e instanceof Error ? e.message : 'That did not save'); }
  }
  const metric = (kind: MetricKind, d: IsoDate) => data.metrics.find((m) => m.kind === kind && m.date === d)?.value;
  const setMetric = (kind: MetricKind, d: IsoDate, value: number | null) => run(async () => {
    await api(`/health-data/metrics/${d}/${kind}`, { method: 'PUT', body: { value } });
    setEditing(null);
    setData((x) => x && { ...x, metrics: [...x.metrics.filter((m) => !(m.kind === kind && m.date === d)), ...(value == null ? [] : [{ date: d, kind, value }])] });
  });
  const loadHabits = () => api<HabitsData>(`/habits?today=${today}`).then(setHabits);
  const setWorkouts = (f: (w: Workout[]) => Workout[]) => setData((x) => x && { ...x, workouts: f(x.workouts) });
  // Gym sessions tick the habits that follow them on the server, so those are read again.
  const log = (t: AnyTraining | null, date: IsoDate, sessionNote: string | null) => run(async () => {
    const row = await api<Workout>('/health-data/workouts', { method: 'POST', body: { id: crypto.randomUUID(), date, ...trainingWorkout(t), note: sessionNote } });
    setWorkouts((w) => [...w, row]);
    setNotice(`Logged ${trainingLabel(row)}`);
    if (row.kind === 'gym') await loadHabits();
  });
  const removeWorkout = (w: Workout) => removeLater(trainingLabel(w), () => setWorkouts((ws) => ws.filter((x) => x.id !== w.id)), () => setWorkouts((ws) => [...ws.filter((x) => x.id !== w.id), w]),
    async () => { await api(`/health-data/workouts/${w.id}`, { method: 'DELETE' }); if (w.kind === 'gym') await loadHabits().catch(() => undefined); });
  const saveNote = (w: Workout, text: string) => run(async () => {
    const row = await api<Workout>(`/health-data/workouts/${w.id}`, { method: 'PATCH', body: { note: text } });
    setWorkouts((ws) => ws.map((x) => (x.id === row.id ? row : x)));
    setNotice('Note saved');
  });
  // Gym check-ins update any gym-following habit on the server.
  const setCheckin = (category: WorkoutCheckin, date: IsoDate, done: boolean) => run(async () => {
    const result = await api<{ workouts: Workout[] }>(`/health-data/checkins/${date}/${category}`, { method: 'PUT', body: { done } });
    setWorkouts((ws) => [...ws.filter((w) => w.date !== date || !isWorkoutCheckin(w, category)), ...result.workouts]);
    setNotice(done ? workoutCheckinLabel(category) + ' logged' : 'Check-in removed');
    if (category === 'gym') await loadHabits();
  });
  const setHabitDay = (h: Habit, value: number) => run(async () => {
    const stepsDone = h.kind === 'steps' ? h.steps!.map(() => value > 0) : null;
    await api(`/habits/${h.id}/days/${today}`, { method: 'PUT', body: { value, stepsDone, today } });
    setHabits((x) => x && { ...x, days: [...x.days.filter((d) => !(d.habitId === h.id && d.date === today)), { habitId: h.id, date: today, value, stepsDone }] });
  });
  const createHabit = (h: object) => run(async () => { await api('/habits', { method: 'POST', body: { id: crypto.randomUUID(), startDate: today, onHealth: true, ...h } }); await loadHabits(); });
  const createWater = () => run(async () => {
    const habit = await api<Habit>('/habits', { method: 'POST', body: { id: crypto.randomUUID(), name: 'Water', kind: 'amount', target: 8, unit: 'glasses', step: 1, schedule: 'daily', startDate: today, color: 'sky' } });
    setPrefs(await api<Preferences>('/preferences', { method: 'PUT', body: { waterHabitId: habit.id } }));
    await loadHabits();
  });
  const updateHabit = (h: Habit, patch: HabitPatch) => run(async () => { await api(`/habits/${h.id}`, { method: 'PATCH', body: patch }); await loadHabits(); });
  const saveMood = () => run(async () => {
    if (!mood) return;
    const now = new Date();
    const row = await api<MoodCheckin>('/health-data/moods', { method: 'POST', body: { id: crypto.randomUUID(), at: now.toISOString(), date: today, hour: now.getHours(), ...mood, tags } });
    setData((x) => x && { ...x, moods: [...x.moods, row] });
    setMood(null); setTags([]);
    setNotice('Check-in saved');
  });

  const todayMoods = data.moods.filter((m) => m.date === today);
  const energy = avg(todayMoods.map((m) => m.energy));
  const last30 = data.moods.filter((m) => m.date > addDays(today, -30));
  const hours = bestHours(last30);
  const sleepMap = new Map(data.metrics.filter((m) => m.kind === 'sleep_minutes').map((m) => [m.date, m.value]));
  const patterns = moodPatterns(last30, sleepMap);
  const days14 = Array.from({ length: 14 }, (_, i) => addDays(today, i - 13));
  const waterHabit = habits?.habits.find((h) => h.id === prefs?.waterHabitId);

  return (
    <div className="split">
      <div className="split-main life">
        <div><h1>Health</h1><div className="sub" style={{ marginTop: 6 }}>Training, habits, sleep, water and how you feel</div></div>

        {!app.plain && <GoogleHealth onSynced={loadData} />}
        <ScreenTime today={today} refreshKey={data.metrics} />
        <div className="health-stats">
          {METRIC_UI.map((m) => {
            const values = days14.map((d) => metric(m.kind, d));
            const known = values.filter((v): v is number => v != null);
            const top = Math.max(...known, 1);
            // Heart rate moves by a few beats, which bars from zero would hide: dots run from its lowest to its highest day.
            const low = Math.min(...known);
            const size = (v: number) => (m.dots ? { marginBottom: top > low ? ((v - low) / (top - low)) * 26 : 13 } : { height: `${Math.max(6, (v / top) * 100)}%` });
            const now = metric(m.kind, today);
            const usual = known.length ? Math.round(avg(known)!) : undefined;
            const start = now ?? usual;
            const points = values.flatMap((v, i) => (v == null ? [] : [`${short(days14[i]!)} ${m.show(v)}`]));
            return (
              <section key={m.kind} className="stat" aria-labelledby={`h-${m.kind}`}>
                <div className="stat-head">
                  <h2 id={`h-${m.kind}`}>{m.name}</h2>
                  <button className="btn g i" aria-label={`${now == null ? 'Log' : 'Edit'} ${m.name.toLowerCase()}`} aria-expanded={editing === m.kind} onClick={() => setEditing(editing === m.kind ? null : m.kind)}>{now == null ? <Plus size={14} /> : <Pencil size={12} />}</button>
                </div>
                {editing === m.kind ? (
                  <form className="stat-form" onKeyDown={(e) => { if (e.key === 'Escape') setEditing(null); }} onSubmit={(e) => {
                    e.preventDefault();
                    const text = (e.currentTarget.elements.namedItem('v') as HTMLInputElement).value.trim();
                    const v = text ? m.parse(text) : null;
                    if (text && v == null) return setNotice(`Couldn't read “${text}”`);
                    void setMetric(m.kind, today, v);
                  }}>
                    <input name="v" className="field" aria-label={`${m.name} today`} autoFocus onFocus={(e) => e.currentTarget.select()} defaultValue={start == null ? '' : m.edit(start)} placeholder={m.hint} />
                    <button className="btn sm p" type="submit">Save</button>
                  </form>
                ) : <b className="stat-value">{now == null ? '–' : m.show(now)}</b>}
                <span className="sub">{usual == null ? app.plain ? 'press + to add today’s' : 'nothing logged yet' : `14-day avg ${m.show(usual)}`}</span>
                <div className="bars" role="img" aria-label={`${m.name}, last 14 days: ${points.join(', ') || 'no entries'}`}>
                  {values.map((v, i) => <span key={days14[i]} title={`${short(days14[i]!)}: ${v != null ? m.show(v) : 'no entry'}`}><i data-none={v == null || undefined} data-low={(v != null && m.low?.(v)) || undefined} data-dot={(v != null && m.dots) || undefined} style={v != null ? size(v) : undefined} /></span>)}
                </div>
              </section>
            );
          })}
        </div>

        {app.plain && <GoogleHealth quiet onSynced={loadData} />}
        <ExpandedHealth metrics={data.metrics} />
        {habits && <HealthHabits data={habits} waterId={prefs?.waterHabitId} today={today} setDay={setHabitDay} create={createHabit} update={updateHabit} />}
        {app.plain ? <Training workouts={data.workouts} today={today} log={(t, d) => void log(t, d, null)} remove={removeWorkout} saveNote={saveNote} /> : <WorkoutCheckins workouts={data.workouts} today={today} setCheckin={setCheckin} />}
        {app.plain ? <GymPlans run={run} didToday={(p) => void log(p.focus, today, p.title)} /> : <details><summary className="sub">Gym plans and detailed sessions</summary><Training workouts={data.workouts} today={today} log={(t, d) => void log(t, d, null)} remove={removeWorkout} saveNote={saveNote} /><GymPlans run={run} didToday={(p) => void log(p.focus, today, p.title)} /></details>}

        <section className="card" aria-labelledby="h-water">
          <h2 id="h-water" className="lab">Water</h2>
          {waterHabit && habits ? <WaterRow habit={waterHabit} data={habits} today={today} setDay={setHabitDay} /> : app.plain ? <button className="btn" style={{ alignSelf: 'flex-start' }} onClick={() => void createWater()}>Count glasses of water, 8 a day</button> : <span className="sub">Link a water habit on <Link href="/">Home</Link> (Water card) to track it here.</span>}
        </section>

        <section className="card" aria-labelledby="h-mood">
          <h2 id="h-mood" className="lab">How do you feel right now?</h2>
          <div className="w-row" style={{ alignItems: 'flex-start', gap: 24 }}>
            <div>
              <span className="sub" style={{ fontSize: 11 }}>energy ↑</span>
              <div className="mood-grid" role="group" aria-label="Pick energy (up) and pleasantness (right)">
                {[5, 4, 3, 2, 1].flatMap((e) => [1, 2, 3, 4, 5].map((p) => (
                  <button key={`${e}${p}`} aria-label={`Energy ${e}, pleasant ${p}`} aria-pressed={mood?.energy === e && mood.pleasant === p} onClick={() => setMood({ energy: e, pleasant: p })}
                    style={{ background: `color-mix(in srgb, ${p >= 3 ? 'var(--green)' : 'var(--peach)'} ${Math.abs(p - 3) * 22 + 10}%, color-mix(in srgb, var(--yellow) ${e * 10}%, var(--base)))` }} />
                )))}
              </div>
              <span className="sub" style={{ fontSize: 11 }}>pleasant →</span>
            </div>
            <div style={{ flex: 1, minWidth: 220, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div role="group" aria-label="Feelings" className="pills">{MOOD_TAGS.map((t) => <button key={t} className="pill" aria-pressed={tags.includes(t)} onClick={() => setTags(tags.includes(t) ? tags.filter((x) => x !== t) : [...tags, t])}>{t}</button>)}</div>
              <button className="btn p" style={{ alignSelf: 'flex-start' }} disabled={!mood} onClick={() => void saveMood()}>Add check-in</button>
              <span className="sub" style={{ fontSize: 12 }}>Log as often as you like; each day shows the average.</span>
              <b>Today{energy != null ? ` · average energy ${energy.toFixed(1)}` : ''}</b>
              {todayMoods.map((m) => <span key={m.id} className="sub" style={{ fontSize: 12.5 }}>{new Date(m.at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', hour12: true })} · energy {m.energy} · pleasant {m.pleasant}{m.tags.length ? ` · ${m.tags.join(', ')}` : ''}</span>)}
              {!todayMoods.length && <span className="sub">No check-ins yet today.</span>}
            </div>
          </div>
          <b>Your best hours · last 30 days</b>
          <div className="heat" role="img" aria-label={hours.best ? `Highest energy: ${DAY[hours.best.day]} ${BLOCKS[hours.best.block]}` : 'Not enough check-ins yet'}>
            <span />{BLOCKS.map((b) => <span key={b} className="sub" style={{ textAlign: 'center' }}>{b}</span>)}
            {hours.grid.flatMap((row, d) => [<span key={`l${d}`} className="sub">{DAY[d]}</span>, ...row.map((v, b) => <i key={`${d}${b}`} style={v == null ? undefined : { background: `color-mix(in srgb, var(--yellow) ${Math.round((v / 5) * 90)}%, var(--surface0))` }} />)])}
          </div>
          <span className="sub" style={{ fontSize: 12 }}>{hours.best ? `Most energy on ${DAY[hours.best.day]} ${BLOCKS[hours.best.block]} (average ${hours.best.avg.toFixed(1)}).` : 'A slot shows once it has 2 check-ins.'}</span>
        </section>

        {patterns.length > 0 && (
          <section className="card" aria-labelledby="h-patterns">
            <h2 id="h-patterns" className="lab">Patterns · last 30 days</h2>
            {patterns.map((p) => <div key={p.title}><b>{p.title}</b><p className="sub" style={{ margin: '4px 0 0', fontSize: 13 }}>{p.detail}</p></div>)}
            <span className="sub" style={{ fontSize: 12 }}>These are patterns in your own entries, counted plainly. They are not causes and not medical advice.</span>
          </section>
        )}
        <span className="sub" style={{ fontSize: 12.5 }}>Workouts, mood, water: logged here. Sleep, steps and heart rate come from Google Health once connected; a number you type wins. Screen time can be entered manually or synced from Android.</span>
      </div>
      <Toast notice={notice} onClose={() => setNotice('')} />
    </div>
  );
}

function WaterRow({ habit, data, today, setDay }: { habit: Habit; data: HabitsData; today: IsoDate; setDay: (h: Habit, value: number) => void }) {
  const v = data.days.find((d) => d.habitId === habit.id && d.date === today)?.value ?? 0;
  const s = streak(habit, { values: new Map(data.days.filter((d) => d.habitId === habit.id).map((d) => [d.date, d.value])), rest: new Set(data.restDays) }, today);
  const step = habit.step ?? 1;
  return (
    <div className="w-row">
      <span><b className="m" style={{ fontSize: 22 }}>{round2(v)}</b> <span className="sub">of {habit.target} {habit.unit} · {isDone(habit, v) ? 'done for today' : `${round2(habit.target - v)} to go`} · {s.count}-day streak</span></span>
      <span style={{ flex: 1 }} />
      <button className="btn" aria-label={`Take back ${step} ${habit.unit}`} disabled={v <= 0} onClick={() => setDay(habit, Math.max(0, round2(v - step)))}>−{step}</button>
      <button className="btn" onClick={() => setDay(habit, round2(v + step))}>+{step}</button>
      <button className="btn p" onClick={() => setDay(habit, round2(v + 1))}>+1 {habit.unit?.replace(/s$/, '')}</button>
    </div>
  );
}
