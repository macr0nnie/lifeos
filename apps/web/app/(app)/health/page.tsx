'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Droplet, Footprints, HeartPulse, Moon, Pencil, Plus, Settings2, Smartphone, Smile, Sparkles, X, type LucideIcon } from 'lucide-react';
import {
  type AnyTraining, DAY_NAMES, addDays, bestHours, dayCheckins, formatDuration, isDone, localToday, metricSummary, MOOD_TAGS, moodPatterns, parseDuration, round2, streak, trainingLabel, trainingWorkout,
  type Habit, type HabitPatch, type IsoDate, type Metric, type MetricKind, type MoodCheckin, type Preferences, type Workout, type WorkoutCheckin,
} from '@lifeos/shared';
import { useAppSettings } from '@/lib/app-settings';
import { showDate, showTime } from '@/lib/dates';
import { api } from '@/lib/client-api';
import { saver, shownFirst } from '@/lib/save';
import { removeLater } from '@/lib/undo';
import type { HabitsData } from '../habits/HabitsApp';
import { Checkins } from './Checkins';
import { DigitalBalance } from './DigitalBalance';
import { EditGoals } from './EditGoals';
import { ExpandedHealth } from './ExpandedHealth';
import { GoalCards } from './GoalCards';
import { PageWidgets } from '../PageWidgets';
import { CustomizeLink } from '../layouts';
import { GoogleHealth } from './GoogleHealth';
import { GymPlans } from './GymPlans';
import { HealthHabits } from './HealthHabits';
import { MoodTrend } from './MoodTrend';
import { Movement } from './Movement';
import { OtherSignals } from './OtherSignals';
import { ScreenTime } from './ScreenTime';
import { SleepRecovery } from './SleepRecovery';
import { Training } from './Training';
import '../life.css';
import './health.css';
import './goals.css';
import { useToday } from '@/lib/today';
import { Bottle } from '@/components/Bottle';
import { CardHead } from '@/components/CardHead';
import { Empty } from '@/components/Empty';
import { PageLoad } from '@/components/PageLoad';
import { Roll } from '@/components/Roll';
import { Toast } from '@/components/Toast';

interface Data { workouts: Workout[]; moods: MoodCheckin[]; metrics: Metric[] }
const DAY = DAY_NAMES.map((d) => d.slice(0, 3));
const BLOCKS = ['0–3', '3–6', '6–9', '9–12', '12–15', '15–18', '18–21', '21–24'];
const short = (d: IsoDate) => showDate(d, { weekday: 'short', day: 'numeric' });
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const METRIC_UI: { kind: MetricKind; name: string; icon: LucideIcon; color: string; hint: string; parse: (s: string) => number | null; show: (v: number) => string; edit: (v: number) => string; low?: (v: number) => boolean; dots?: boolean }[] = [
  { kind: 'sleep_minutes', name: 'Sleep', icon: Moon, color: 'lavender', hint: 'e.g. 7:20', parse: parseDuration, show: formatDuration, edit: formatDuration, low: (v) => v < 360 },
  { kind: 'steps', name: 'Steps', icon: Footprints, color: 'green', hint: 'steps', parse: (s) => (/^\d[\d,]*$/.test(s.trim()) ? Number(s.replace(/,/g, '')) : null), show: (v) => v.toLocaleString(), edit: String },
  { kind: 'resting_hr', name: 'Resting HR', icon: HeartPulse, color: 'red', hint: 'bpm', parse: (s) => (/^\d{2,3}$/.test(s.trim()) ? Number(s) : null), show: (v) => `${v} bpm`, edit: String, dots: true },
  { kind: 'screen_minutes', name: 'Screen time', icon: Smartphone, color: 'sapphire', hint: 'e.g. 3:15', parse: parseDuration, show: formatDuration, edit: formatDuration },
];

// Unpleasant to pleasant.
const MOOD_COLOR = ['red', 'peach', 'yellow', 'green', 'teal'];
const moodColor = (pleasant: number) => `var(--${MOOD_COLOR[Math.round(pleasant) - 1]})`;

export default function HealthPage() {
  const today = useToday();
  const { app } = useAppSettings();
  const [data, setData] = useState<Data | null>(null);
  const [habits, setHabits] = useState<HabitsData | null>(null);
  const [prefs, setPrefs] = useState<Preferences | null>(null);
  const [editing, setEditing] = useState<{ kind: MetricKind; day: IsoDate } | null>(null);
  const [mood, setMood] = useState<{ energy: number; pleasant: number } | null>(null);
  const [tags, setTags] = useState<string[]>([]);
  const [editGoals, setEditGoals] = useState(false);
  const [notice, setNotice] = useState('');

  const loadData = useCallback(() => api<Data>(`/health-data?today=${localToday()}`).then(setData, (e) => setNotice(e.message)), []);
  useEffect(() => {
    const day = localToday();
    void loadData();
    api<HabitsData>(`/habits?today=${day}`).then(setHabits, (e) => setNotice(e.message));
    api<Preferences>('/preferences').then(setPrefs, (e) => setNotice(e.message));
  }, [loadData]);
  if (!today || !data) return <PageLoad title="Health" problem={notice} />;

  const run = saver(setNotice);
  const metric = (kind: MetricKind, d: IsoDate) => data.metrics.find((m) => m.kind === kind && m.date === d)?.value;
  const setMetric = (kind: MetricKind, d: IsoDate, value: number | null) => run(async () => {
    await api(`/health-data/metrics/${d}/${kind}`, { method: 'PUT', body: { value } });
    setEditing(null);
    setData((x) => x && { ...x, metrics: [...x.metrics.filter((m) => !(m.kind === kind && m.date === d)), ...(value == null ? [] : [{ date: d, kind, value, source: 'typed' as const }])] });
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
  const setCheckin = (category: WorkoutCheckin, date: IsoDate, done: boolean) => run(async () => {
    const day = await api<{ workouts: Workout[] }>(`/health-data/checkins/${date}/${category}`, { method: 'PUT', body: { done } });
    setWorkouts((ws) => [...ws.filter((w) => !dayCheckins(ws, date).rows.includes(w)), ...day.workouts]);
    await loadHabits();
  });
  const removeWorkout = (w: Workout) => removeLater(trainingLabel(w), () => setWorkouts((ws) => ws.filter((x) => x.id !== w.id)), () => setWorkouts((ws) => [...ws.filter((x) => x.id !== w.id), w]),
    async () => { await api(`/health-data/workouts/${w.id}`, { method: 'DELETE' }); if (w.kind === 'gym') await loadHabits().catch(() => undefined); });
  const saveNote = (w: Workout, text: string) => run(async () => {
    const row = await api<Workout>(`/health-data/workouts/${w.id}`, { method: 'PATCH', body: { note: text } });
    setWorkouts((ws) => ws.map((x) => (x.id === row.id ? row : x)));
    setNotice('Note saved');
  });
  const setHabitDay = (h: Habit, value: number) => run(async () => {
    const stepsDone = h.kind === 'steps' ? h.steps!.map(() => value > 0) : null;
    const old = habits?.days.find((d) => d.habitId === h.id && d.date === today);
    const show = (day?: HabitsData['days'][number]) => setHabits((x) => x && { ...x, days: [...x.days.filter((d) => !(d.habitId === h.id && d.date === today)), ...(day ? [day] : [])] });
    await shownFirst(() => show({ habitId: h.id, date: today, value, stepsDone }), () => api(`/habits/${h.id}/days/${today}`, { method: 'PUT', body: { value, stepsDone, today } }), () => show(old));
  });
  const createHabit = (h: object) => run(async () => { await api('/habits', { method: 'POST', body: { id: crypto.randomUUID(), startDate: today, onHealth: true, ...h } }); await loadHabits(); });
  const createWater = () => run(async () => {
    const habit = await api<Habit>('/habits', { method: 'POST', body: { id: crypto.randomUUID(), name: 'Water', kind: 'amount', target: 8, unit: 'glasses', step: 1, schedule: 'daily', startDate: today, color: 'sky' } });
    setPrefs(await api<Preferences>('/preferences', { method: 'PUT', body: { waterHabitId: habit.id } }));
    await loadHabits();
  });
  const updateHabit = (h: Habit, patch: HabitPatch) => run(async () => { await api(`/habits/${h.id}`, { method: 'PATCH', body: patch }); await loadHabits(); });
  const removeMood = (m: MoodCheckin) => removeLater('check-in', () => setData((x) => x && { ...x, moods: x.moods.filter((o) => o.id !== m.id) }),
    () => setData((x) => x && { ...x, moods: [...x.moods.filter((o) => o.id !== m.id), m].sort((a, b) => a.at.localeCompare(b.at)) }), () => api(`/health-data/moods/${m.id}`, { method: 'DELETE' }));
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
  const days30 = Array.from({ length: 30 }, (_, i) => addDays(today, i - 29)).map((d) => ({ d, moods: last30.filter((m) => m.date === d) }));
  const waterHabit = habits?.habits.find((h) => h.id === prefs?.waterHabitId);

  const measurements = METRIC_UI.map((m) => {
      const values = days14.map((d) => metric(m.kind, d));
      const known = values.filter((v): v is number => v != null);
      const top = Math.max(...known, 1);
      // Heart rate moves by a few beats, which bars from zero would hide: dots run from its lowest to its highest day.
      const low = Math.min(...known);
      const size = (v: number) => (m.dots ? { marginBottom: top > low ? ((v - low) / (top - low)) * 50 : 25 } : { height: `${Math.max(6, (v / top) * 100)}%` });
      const now = metric(m.kind, today);
      const { latest, usual } = metricSummary(data.metrics, m.kind, today);
      const day = editing?.kind === m.kind ? editing.day : null;
      const start = day ? metric(m.kind, day) ?? usual : null;
      const points = values.flatMap((v, i) => (v == null ? [] : [`${short(days14[i]!)} ${m.show(v)}`]));
      return (
        <section key={m.kind} className="stat" style={{ '--c': `var(--${m.color})` } as React.CSSProperties} aria-labelledby={`h-${m.kind}`}>
          <div className="stat-head">
            <h2 id={`h-${m.kind}`}><m.icon size={14} aria-hidden /> {m.name}</h2>
            <button className="btn g i" aria-label={`${now == null ? 'Log' : 'Edit'} ${m.name.toLowerCase()}`} aria-expanded={!!day} onClick={() => setEditing(day ? null : { kind: m.kind, day: today })}>{now == null ? <Plus size={14} /> : <Pencil size={12} />}</button>
          </div>
          {day ? (
            <form className="stat-form" onKeyDown={(e) => { if (e.key === 'Escape') setEditing(null); }} onSubmit={(e) => {
              e.preventDefault();
              const text = (e.currentTarget.elements.namedItem('v') as HTMLInputElement).value.trim();
              const v = text ? m.parse(text) : null;
              if (text && v == null) return setNotice(`Couldn't read “${text}”`);
              void setMetric(m.kind, day, v);
            }}>
              <input key={day} name="v" className="field" aria-label={`${m.name} ${day === today ? 'today' : short(day)}`} autoFocus onFocus={(e) => e.currentTarget.select()} defaultValue={start == null ? '' : m.edit(start)} placeholder={m.hint} />
              <select className="field" aria-label="Which day" value={day} onChange={(e) => setEditing({ kind: m.kind, day: e.target.value })}>
                {[...days14].reverse().map((d) => <option key={d} value={d}>{d === today ? 'Today' : short(d)}</option>)}
              </select>
              <button className="btn sm p" type="submit">Save</button>
            </form>
          ) : <b className="stat-value">{latest ? m.show(latest.value) : '–'}</b>}
          {latest && <span className="sub">{latest.date === today ? 'Today' : short(latest.date)}{latest.source === 'typed' && ', typed in'}</span>}
          <span className="sub">{usual == null ? app.plain ? 'press + to add today’s' : 'nothing logged yet' : `14-day avg ${m.show(usual)}`}</span>
          <div className="bars" role="img" aria-label={`${m.name}, last 14 days: ${points.join(', ') || 'no entries'}`}>
            {values.map((v, i) => <span key={days14[i]} title={`${short(days14[i]!)}: ${v != null ? m.show(v) : 'no entry'}`}><i data-none={!v || undefined} data-low={(v != null && m.low?.(v)) || undefined} data-dot={(v != null && m.dots) || undefined} style={v ? size(v) : undefined} /></span>)}
          </div>
        </section>
      );
    });
  const water = (
    <section className="card" aria-labelledby="h-water">
      {waterHabit && habits ? <Water habit={waterHabit} data={habits} today={today} setDay={setHabitDay} /> : (
        <>
          <CardHead id="h-water" icon={Droplet} color="sky" title="Water" />
          <div className="water"><Bottle level={0.35} />{app.plain && habits && prefs
            ? <button className="btn" onClick={() => void createWater()}>Count glasses of water, 8 a day</button>
            : <span className="sub">{habits && prefs ? <>Pick the habit that counts your water on <Link href="/">Home</Link>, in its Water card. Then this bottle fills as you drink.</> : 'Loading…'}</span>}</div>
        </>
      )}
    </section>
  );
  const healthHabits = habits && <HealthHabits data={habits} waterId={prefs?.waterHabitId} today={today} setDay={setHabitDay} create={createHabit} update={updateHabit} />;
  const moodGrid = (
    <div>
      <span className="sub" style={{ fontSize: 11 }}>energy ↑</span>
      <div className="mood-grid" role="group" aria-label="Pick energy (up) and pleasantness (right)">
        {[5, 4, 3, 2, 1].flatMap((e) => [1, 2, 3, 4, 5].map((p) => (
          <button key={`${e}${p}`} aria-label={`Energy ${e}, pleasant ${p}`} aria-pressed={mood?.energy === e && mood.pleasant === p} onClick={() => setMood({ energy: e, pleasant: p })}
            style={{ background: `color-mix(in srgb, ${moodColor(p)} ${25 + e * 13}%, var(--base))` }} />
        )))}
      </div>
      <span className="sub" style={{ fontSize: 11 }}>pleasant →</span>
    </div>
  );
  const moodToday = (
    <>
      <div role="group" aria-label="Feelings" className="pills">{MOOD_TAGS.map((t) => <button key={t} className="pill" aria-pressed={tags.includes(t)} onClick={() => setTags(tags.includes(t) ? tags.filter((x) => x !== t) : [...tags, t])}>{t}</button>)}</div>
      <button className="btn p" style={{ alignSelf: 'flex-start' }} disabled={!mood} onClick={() => void saveMood()}>Add check-in</button>
      <span className="sub" style={{ fontSize: 12 }}>Log as often as you like; each day shows the average.</span>
      <b>Today{energy != null ? ` · average energy ${energy.toFixed(1)}` : ''}</b>
      {todayMoods.map((m) => <span key={m.id} className="mood-line" data-item><i className="dot" style={{ background: moodColor(m.pleasant) }} /><span className="sub">{showTime(m.at)} · energy {m.energy} · pleasant {m.pleasant}{m.tags.length ? ` · ${m.tags.join(', ')}` : ''}</span><button className="item-x" aria-label="Delete this check-in" onClick={() => removeMood(m)}><X size={14} /></button></span>)}
      {!todayMoods.length && <span className="sub">No check-ins yet today.</span>}
    </>
  );
  const heat = (
    <>
      <div className="heat" role="img" aria-label={hours.best ? `Highest energy: ${DAY[hours.best.day]} ${BLOCKS[hours.best.block]}` : 'Not enough check-ins yet'}>
        <span />{BLOCKS.map((b) => <span key={b} className="sub" style={{ textAlign: 'center' }}>{b}</span>)}
        {hours.grid.flatMap((row, d) => [<span key={`l${d}`} className="sub">{DAY[d]}</span>, ...row.map((v, b) => <i key={`${d}${b}`} style={v == null ? undefined : { background: `color-mix(in srgb, var(--green) ${Math.round((v / 5) * 90)}%, var(--surface0))` }} />)])}
      </div>
      <span className="sub" style={{ fontSize: 12 }}>{hours.best ? `Most energy on ${DAY[hours.best.day]} ${BLOCKS[hours.best.block]} (average ${hours.best.avg.toFixed(1)}).` : 'A slot shows once it has 2 check-ins.'}</span>
    </>
  );
  const patternCard = patterns.length > 0 && (
    <section className="card" aria-labelledby="h-patterns">
      <CardHead id="h-patterns" icon={Sparkles} color="mauve" title="Patterns" note="last 30 days" />
      {patterns.map((p) => <div key={p.title}><b>{p.title}</b><p className="sub" style={{ margin: '4px 0 0', fontSize: 13 }}>{p.detail}</p></div>)}
      <span className="sub" style={{ fontSize: 12 }}>These are patterns in your own entries, counted plainly. They are not causes and not medical advice.</span>
    </section>
  );
  const bare = !data.metrics.length && !data.moods.length && !data.workouts.length;
  const sources = <span className="sub" style={{ fontSize: 12.5 }}>Workouts, mood, water: logged here. Sleep, steps and heart rate come from Google Health or the Android app once connected; a number you type wins. Screen time is typed in or comes from the Android app.</span>;

  if (app.plain) return (
    <div className="split">
      <div className="split-main sheets life">
        <PageWidgets page="healthPlain" title="Health" head={(
          <header className="page-top"><div><h1>Health</h1><div className="sub">Training, habits, sleep, water and how you feel</div></div><CustomizeLink /></header>
        )} parts={{
          numbers: <div className="sheet health-top" data-cols="4">{measurements}</div>,
          watch: <ExpandedHealth metrics={data.metrics} />,
          screen: <ScreenTime today={today} refreshKey={data.metrics} />,
          google: <GoogleHealth quiet onSynced={loadData} />,
          training: <Training workouts={data.workouts} today={today} log={(t, d) => void log(t, d, null)} remove={removeWorkout} saveNote={saveNote} />,
          water,
          habits: healthHabits,
          plans: <GymPlans run={run} didToday={(p) => void log(p.focus, today, p.title)} />,
          feel: (
          <div className="card">
          <CardHead id="h-mood" icon={Smile} color="yellow" title="How do you feel right now?" />
          <div className="w-row" style={{ alignItems: 'flex-start', gap: 28 }}>
            {moodGrid}
            <div style={{ flex: 1, minWidth: 220, display: 'flex', flexDirection: 'column', gap: 8 }}>{moodToday}</div>
          </div>
          </div>
          ),
          hours: (
          <div className="card mood-charts">
          <div>
          <b>Your best hours <span className="sub">last 30 days</span></b>
          {heat}
          </div>
          <div>
            <b>Each day <span className="sub">last 30 days</span></b>
            <div className="mood-days" role="img" aria-label={`How pleasant each day was: ${days30.filter((x) => x.moods.length).map((x) => `${short(x.d)} ${avg(x.moods.map((m) => m.pleasant))!.toFixed(1)}`).join(', ') || 'no check-ins yet'}`}>
              {days30.map(({ d, moods }) => <i key={d} title={`${short(d)}: ${moods.length ? `pleasant ${avg(moods.map((m) => m.pleasant))!.toFixed(1)}` : 'no check-in'}`} data-ring={moods.some((m) => m.tags.includes('anxious')) || undefined}
                style={moods.length ? { background: `color-mix(in srgb, ${moodColor(avg(moods.map((m) => m.pleasant))!)} 75%, var(--base))` } : undefined} />)}
            </div>
            <span className="sub" style={{ fontSize: 12 }}>From red for a hard day to teal for a good one. A ring marks an anxious check-in.</span>
          </div>
          </div>
          ),
          patterns: patternCard,
        }} />
        {sources}
      </div>
      <Toast notice={notice} onClose={() => setNotice('')} />
    </div>
  );
  return (
    <div className="split">
      <div className="split-main sheets life aim-page">
        <PageWidgets page="health" title="Health" look="cards" head={(
          <>
          <header className="page-top">
            <div><h1>Feel better, one day at a time</h1><div className="sub">Sleep better, move regularly, protect your attention</div></div>
            <button className="btn" aria-expanded={editGoals} onClick={() => setEditGoals(!editGoals)}><Settings2 size={16} /> Edit goals</button>
            <CustomizeLink />
          </header>
          {editGoals && <EditGoals close={() => setEditGoals(false)} say={setNotice} />}
          </>
        )} parts={{
          goals: bare
            ? <section className="aim-widget"><Empty start="Add last night’s sleep" onStart={() => setEditing({ kind: 'sleep_minutes', day: today })}>Your sleep, movement, screen time and energy show up here, next to your goals. Type them in, or connect Google Health or the Android app.</Empty></section>
            : <GoalCards goals={app.goals} metrics={data.metrics} moods={data.moods} today={today} />,
          sleep: !bare && <SleepRecovery metrics={data.metrics} today={today} goal={app.goals.sleep} />,
          movement: !bare && <Movement goals={app.goals} workoutGoal={app.gymDays} metrics={data.metrics} workouts={data.workouts} today={today} />,
          checkins: <Checkins workouts={data.workouts} today={today} setCheckin={setCheckin} remove={removeWorkout} />,
          habits: healthHabits,
          screen: !bare && <DigitalBalance metrics={data.metrics} today={today} goal={app.goals.screen} reload={loadData} />,
          mood: (
              <section className="aim-widget" aria-labelledby="h-mood">
                <div className="aim-title"><Smile size={18} aria-hidden /><h2 id="h-mood">Mood &amp; energy</h2></div>
                <div className="aim-mood-row">{moodGrid}<div>{moodToday}</div></div>
                <MoodTrend moods={data.moods} today={today} />
                <div className="aim-hours"><h3>Your best hours, last 30 days</h3>{heat}</div>
              </section>
          ),
          water,
          measurements: (
          <section className="aim-widget" aria-labelledby="h-measurements">
            <div className="aim-title"><h2 id="h-measurements">Manual measurements</h2><span className="sub">Type a number when no device sends it</span></div>
            <div className="aim-measurements">{measurements}</div>
          </section>
          ),
          signals: !bare && <OtherSignals metrics={data.metrics} today={today} />,
          google: <GoogleHealth onSynced={loadData} />,
          patterns: patternCard,
        }} />
        {sources}
      </div>
      <Toast notice={notice} onClose={() => setNotice('')} />
    </div>
  );
}

function Water({ habit, data, today, setDay }: { habit: Habit; data: HabitsData; today: IsoDate; setDay: (h: Habit, value: number) => void }) {
  const v = data.days.find((d) => d.habitId === habit.id && d.date === today)?.value ?? 0;
  const s = streak(habit, { values: new Map(data.days.filter((d) => d.habitId === habit.id).map((d) => [d.date, d.value])), rest: new Set(data.restDays) }, today);
  const step = habit.step ?? 1;
  return (
    <>
      <CardHead id="h-water" icon={Droplet} color="sky" title="Water" note={s.count > 0 && `${s.count}-day streak`} />
      <div className="water">
        <Bottle level={v / habit.target} />
        <div>
          <span><Roll className="m water-now" value={v} text={String(round2(v))} /> <span className="sub">of {habit.target} {habit.unit}</span></span>
          {habit.target <= 12 && <span className="drops" aria-hidden>{Array.from({ length: Math.ceil(habit.target) }, (_, i) => <Droplet key={i} size={18} data-on={v >= i + 1 || undefined} data-part={(v > i && v < i + 1) || undefined} />)}</span>}
          <span className="sub">{isDone(habit, v) ? 'Done for today' : `${round2(habit.target - v)} to go`}</span>
          <div className="w-row">
            <button className="btn" aria-label={`Take back ${step} ${habit.unit}`} disabled={v <= 0} onClick={() => setDay(habit, Math.max(0, round2(v - step)))}>−{step}</button>
            {step !== 1 && <button className="btn" onClick={() => setDay(habit, round2(v + step))}>+{step}</button>}
            <button className="btn p" onClick={() => setDay(habit, round2(v + 1))}>+1 {habit.unit?.replace(/(ss|sh|ch|x)es$/, '$1').replace(/([^s])s$/, '$1')}</button>
          </div>
        </div>
      </div>
    </>
  );
}
