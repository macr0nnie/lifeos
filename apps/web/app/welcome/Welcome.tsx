'use client';
import { useRef, useState } from 'react';
import { KeyRound } from 'lucide-react';
import { Brand } from '@/components/Brand';
import { currencyFor, localToday, STARTER_PAGES, type PageId } from '@lifeos/shared';
import { CurrencySelect } from '@/components/CurrencySelect';
import { PagePicker } from '@/components/PagePicker';
import { RecoveryKey } from '@/components/RecoveryKey';
import { api } from '@/lib/client-api';
import { useHydrated } from '@/lib/hydrated';
import { HABIT_IDEAS } from '@/lib/habit-ideas';

type Step = 'key' | 'pages' | 'basics' | 'first';

const locale = () => (typeof navigator === 'undefined' ? 'en-US' : navigator.language);
const startsSunday = () => ['US', 'CA', 'MX', 'BR', 'JP', 'KR', 'IN', 'PH', 'ZA', 'HK'].includes(locale().split('-').at(-1)!);

/** A new account's first visit. Everything here can be changed later under Pages and Your account. */
export function Welcome({ name, isOwner, hasKey }: { name: string; isOwner: boolean; hasKey: boolean }) {
  const saving = useRef(false);
  const starterIds = useRef(new Map<string, string>());
  function starterId(key: string) {
    if (!starterIds.current.has(key)) starterIds.current.set(key, crypto.randomUUID());
    return starterIds.current.get(key)!;
  }
  const [at, setAt] = useState(0);
  const [key, setKey] = useState('');
  const [pages, setPages] = useState<PageId[]>(STARTER_PAGES);
  const [currency, setCurrency] = useState(() => currencyFor(locale()));
  const [weekStart, setWeekStart] = useState<0 | 6>(() => (startsSunday() ? 6 : 0));
  const [task, setTask] = useState('');
  const [habits, setHabits] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const hydrated = useHydrated();
  const [error, setError] = useState('');
  const [finished, setFinished] = useState(false);

  const steps: Step[] = ['key', 'pages', 'basics', ...(pages.includes('tasks') || pages.includes('habits') ? ['first' as const] : [])];
  const step = steps[at]!;
  const last = at === steps.length - 1;

  async function run(job: () => Promise<void>, leavesPage = false) {
    if (!hydrated || saving.current) return;
    saving.current = true;
    setBusy(true);
    setError('');
    try {
      await job();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'That did not save');
      saving.current = false;
      setBusy(false);
      return;
    }
    if (leavesPage) {
      setFinished(true);
      window.location.replace('/');
      return;
    }
    saving.current = false;
    setBusy(false);
  }
  const makeKey = () => run(async () => setKey((await api<{ key: string }>('/account/recovery-key', { method: 'POST', body: {}, idempotent: false })).key));
  const finish = () => run(async () => {
    const today = localToday();
    if (pages.includes('tasks') && task.trim()) {
      await api('/tasks', { method: 'POST', body: { id: starterId('task:' + task.trim()), title: task.trim(), dueDate: today } });
      setTask(''); // so a second try, after a later save failed, doesn't add it twice
    }
    if (pages.includes('habits')) {
      for (const habit of HABIT_IDEAS.filter((h) => habits.includes(h.name))) {
        await api('/habits', { method: 'POST', body: { id: starterId('habit:' + habit.name), ...habit, kind: 'check', schedule: 'daily', startDate: today } });
        setHabits((hs) => hs.filter((h) => h !== habit.name));
      }
    }
    await api('/preferences', { method: 'PUT', body: { app: { welcome: false, pages, currency }, calendar: { weekStart } } });
  }, true);

  return (
    <main className="welcome">
      <form className="card" aria-labelledby="h-welcome" onSubmit={(e) => { e.preventDefault(); if (!hydrated || busy) return; if (last) void finish(); else { setError(''); setAt(at + 1); } }}>
        <div className="welcome-top">
          <Brand style={{ padding: 0 }} />
          <span className="sub">Step {at + 1} of {steps.length}</span>
        </div>
        <span className="welcome-bar" aria-hidden>{steps.map((s, i) => <i key={s} data-on={i <= at || undefined} />)}</span>

        {step === 'key' && <>
          <h1 id="h-welcome">Welcome, {name}</h1>
          <p>First, save a recovery key. It is the way back in if you forget your password or lose your device.</p>
          {key ? <RecoveryKey value={key} /> : hasKey ? <p className="sub">You already have a recovery key.</p>
            : <button type="button" className="btn p" style={{ alignSelf: 'flex-start' }} disabled={!hydrated || busy} onClick={() => void makeKey()}><KeyRound size={14} /> Make my recovery key</button>}
        </>}

        {step === 'pages' && <>
          <h1 id="h-welcome">What do you want help with?</h1>
          <p>Pick as few as you like. The rest stay out of your way until you add them.</p>
          <PagePicker plain picked={pages} isOwner={isOwner} onChange={setPages} />
        </>}

        {step === 'basics' && <>
          <h1 id="h-welcome">Your basics</h1>
          <div className="stack"><span className="lab" id="l-week">Your week starts on</span>
            <div className="pills" role="group" aria-labelledby="l-week">
              {([[0, 'Monday'], [6, 'Sunday']] as const).map(([v, day]) => <button key={v} type="button" className="pill" aria-pressed={weekStart === v} onClick={() => setWeekStart(v)}>{day}</button>)}
            </div>
          </div>
          <label className="stack" style={{ maxWidth: 280 }}><span className="lab">Your currency</span><CurrencySelect value={currency} onChange={setCurrency} /></label>
          <p className="sub">You don’t have to connect any other app. LifeOS works with what you type, and connections are optional.</p>
        </>}

        {step === 'first' && <>
          <h1 id="h-welcome">Start with one thing</h1>
          {pages.includes('tasks') && <label className="stack"><span className="lab">Something to do today</span><input className="field" value={task} maxLength={200} onChange={(e) => setTask(e.target.value)} placeholder="Call the dentist" /></label>}
          {pages.includes('habits') && <div className="stack"><span className="lab" id="l-habits">Something to do every day</span>
            <div className="pills" role="group" aria-labelledby="l-habits">
              {HABIT_IDEAS.map((h) => <button key={h.name} type="button" className="pill" aria-pressed={habits.includes(h.name)} onClick={() => setHabits(habits.includes(h.name) ? habits.filter((x) => x !== h.name) : [...habits, h.name])}>{h.name}</button>)}
            </div>
          </div>}
          <p className="sub">Or leave this empty and look around first. To put LifeOS on your phone, open Settings and choose On your phone.</p>
        </>}

        {busy && !finished && <p className="sub" role="status">{last ? 'Saving your setup. This may take a moment.' : 'Making your key…'}</p>}
        {finished && <p className="sub" role="status">Your setup is saved. Opening LifeOS. <a href="/">Continue to Home</a> if the page does not open.</p>}
        {error && <p className="err" role="alert" style={{ margin: 0 }}>{error}</p>}
        <div className="welcome-foot">
          {at > 0 && <button type="button" className="btn g" disabled={!hydrated || busy} onClick={() => setAt(at - 1)}>Back</button>}
          <button className={step === 'key' && !key && !hasKey ? 'btn' : 'btn p'} disabled={!hydrated || busy}>{last ? 'Open LifeOS' : step === 'key' && !key && !hasKey ? 'Skip for now' : key && step === 'key' ? 'I saved it' : 'Next'}</button>
        </div>
      </form>
    </main>
  );
}
