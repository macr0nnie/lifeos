'use client';
import { useEffect, useState } from 'react';
import {
  Banknote, Bath, BedDouble, BookOpen, BriefcaseBusiness, Car, Check, CookingPot, Dumbbell, FileText, Gamepad2, HeartPulse, House, Monitor, Palette, PawPrint, Pencil, Plus,
  Refrigerator, Smartphone, Sofa, Sprout, Trash2, WashingMachine, X, type LucideIcon,
} from 'lucide-react';
import {
  addDays, AREA_ICONS, DAY_NAMES, daysBetween, howOften, neglect, routineDueIn, skipTo, splitEvery, UNIT_DAYS, weekday,
  type AreaIcon, type EveryUnit, type IsoDate, type Routine, type RoutineArea,
} from '@lifeos/shared';
import { showDate } from '@/lib/dates';
import { api } from '@/lib/client-api';
import { sendDraft } from '@/lib/draft';
import { altArrow, startDrag } from '@/lib/drag';
import type { RoutineStore } from './useRoutines';
import { useKept } from '@/lib/kept';

const ICONS: Record<AreaIcon, LucideIcon> = {
  house: House, kitchen: CookingPot, fridge: Refrigerator, bath: Bath, bed: BedDouble, sofa: Sofa, laundry: WashingMachine, plant: Sprout, pet: PawPrint, car: Car,
  computer: Monitor, phone: Smartphone, career: BriefcaseBusiness, paperwork: FileText, money: Banknote, study: BookOpen, creative: Palette, health: HeartPulse, fitness: Dumbbell, games: Gamepad2,
};
const SCREENS = [['areas', 'Areas'], ['neglected', 'Not done in a while'], ['week', 'Next 7 days']] as const;
type Screen = (typeof SCREENS)[number][0];
interface ScreenProps { store: RoutineStore; today: IsoDate }

// Fresh, due today, late, or late by a whole round or more.
const tone = (r: Routine, today: IsoDate) => { const late = -routineDueIn(r, today); return late < 0 ? 'green' : late === 0 ? 'yellow' : neglect(r, today) >= 2 ? 'red' : 'peach'; };
const toneVar = (t: string) => ({ '--tone': `var(--${t})` }) as React.CSSProperties;
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const day = (d: IsoDate, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long' }) => showDate(d, opts);

function dueText(r: Routine, today: IsoDate) {
  const n = routineDueIn(r, today);
  if (r.lastDoneOn === today) return 'done today';
  return n < 0 ? `${plural(-n, 'day')} late` : n === 0 ? 'due today' : n === 1 ? 'tomorrow' : `in ${n} days`;
}
function agoText(r: Routine, today: IsoDate) {
  if (!r.lastDoneOn) return 'never done';
  const n = daysBetween(r.lastDoneOn, today);
  return n === 0 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`;
}
const worstFirst = (today: IsoDate) => (a: Routine, b: Routine) => neglect(b, today) - neglect(a, today);

function Tick({ r, store, today }: ScreenProps & { r: Routine }) {
  const done = r.lastDoneOn === today;
  return (
    <button className="r-tick" aria-label={`Done: ${r.name}`} aria-pressed={done} onClick={(e) => { e.stopPropagation(); void store.toggle(r.id); }}>
      <i>{done && <Check size={14} strokeWidth={3} />}</i>
    </button>
  );
}

export function RoutinesView({ store, today }: ScreenProps) {
  const [screen, setScreen] = useKept<Screen>('tasks.routines', 'areas');
  return (
    <section aria-label="Routines" className="routines">
      <div role="tablist" aria-label="Routine screens" className="r-tabs">
        {SCREENS.map(([id, label]) => <button key={id} role="tab" aria-selected={screen === id} onClick={() => setScreen(id)}>{label}</button>)}
      </div>
      {screen === 'areas' && <Areas store={store} today={today} />}
      {screen === 'neglected' && <Neglected store={store} today={today} />}
      {screen === 'week' && <NextDays store={store} today={today} />}
    </section>
  );
}

const Lead = ({ title, children }: { title: string; children: React.ReactNode }) => <header className="r-lead"><h2>{title}</h2><p className="sub">{children}</p></header>;

function Areas({ store, today }: ScreenProps) {
  const { routines, areas } = store;
  const worst = [...routines].sort(worstFirst(today))[0];
  const late = routines.filter((r) => routineDueIn(r, today) < 0).length;
  const due = routines.filter((r) => routineDueIn(r, today) === 0).length;
  const loose = routines.filter((r) => !areas.some((a) => a.id === r.areaId));
  const title = !routines.length ? 'What do you want to keep up with?' : !late && !due ? 'All caught up' : !late ? `${due} due today`
    : `${areas.find((a) => a.id === worst!.areaId)?.name ?? worst!.name} has waited the longest`;
  return (
    <>
      <Lead title={title}>
        {routines.length ? `${late} late, ${due} due today. An area takes the colour of its most neglected routine.`
          : 'Make an area for a room or a part of your life, then add what comes back in it.'}
      </Lead>
      <div className="r-areas">
        {[...areas].map((a) => ({ a, own: routines.filter((r) => r.areaId === a.id).sort(worstFirst(today)) }))
          .sort((x, y) => (y.own[0] ? neglect(y.own[0], today) : 0) - (x.own[0] ? neglect(x.own[0], today) : 0))
          .map(({ a, own }) => <AreaCard key={a.id} area={a} own={own} store={store} today={today} />)}
        {loose.length > 0 && <AreaCard area={null} own={loose.sort(worstFirst(today))} store={store} today={today} />}
        <div className="r-area r-new">
          <h3>New area</h3>
          <AddLine label="New area" placeholder="Kitchen, Computer, Career…" onAdd={async (name) => { const id = await store.addArea(name); if (id) store.setOpened({ kind: 'area', id }); return id; }} />
        </div>
      </div>
    </>
  );
}

function AreaCard({ area, own, store, today }: ScreenProps & { area: RoutineArea | null; own: Routine[] }) {
  const waiting = own.filter((r) => routineDueIn(r, today) <= 0).length;
  const Icon = area ? ICONS[area.icon] : House;
  const name = area?.name ?? 'No area';
  return (
    <section className="r-area" aria-label={name} style={toneVar(own[0] ? tone(own[0], today) : 'overlay1')}>
      <div className="r-area-head">
        <div>
          <h3>{name}</h3>
          <span className="tone">{waiting ? `${waiting} to do` : own.length ? 'All caught up' : 'Nothing here yet'}</span>
        </div>
        {area && (
          <button className="r-icon" aria-label={`Edit area ${name}`} title="Change icon or name" onClick={() => store.setOpened({ kind: 'area', id: area.id })}>
            <Pencil size={14} aria-hidden /><Icon size={60} strokeWidth={1.1} aria-hidden />
          </button>
        )}
      </div>
      <div>
        {own.map((r) => (
          <div key={r.id} className="r-row" style={toneVar(tone(r, today))}>
            <Tick r={r} store={store} today={today} />
            <button className="r-name" onClick={() => store.setOpened({ kind: 'routine', id: r.id })}>{r.name}</button>
            <span className={routineDueIn(r, today) <= 0 ? 'tone' : 'sub'}>{dueText(r, today)}</span>
          </div>
        ))}
        {area && <AddLine label={`Add to ${name}`} placeholder="Add, e.g. tidy up every 2 weeks" onAdd={(text) => store.add(text, area.id)} />}
      </div>
    </section>
  );
}

function AddLine({ label, placeholder, onAdd }: { label: string; placeholder: string; onAdd: (text: string) => Promise<unknown> }) {
  const [text, setText] = useState('');
  return (
    <form className="r-add" onSubmit={(e) => { e.preventDefault(); if (text.trim()) void sendDraft(text.trim(), setText, onAdd); }}>
      <button type="submit" aria-label={label}><Plus size={16} /></button>
      <input aria-label={label} placeholder={placeholder} value={text} maxLength={120} onChange={(e) => setText(e.target.value)} />
    </form>
  );
}

const SCALE = 2.4; // the bar's right end, in rounds
function Neglected({ store, today }: ScreenProps) {
  const sorted = [...store.routines].sort(worstFirst(today));
  const top = sorted[0] && routineDueIn(sorted[0], today) < 0 ? sorted[0] : null;
  const where = (r: Routine) => [store.areas.find((a) => a.id === r.areaId)?.name, howOften(r)].filter(Boolean).join(', ');
  const Icon = ICONS[store.areas.find((a) => a.id === top?.areaId)?.icon ?? 'house'];
  return (
    <>
      <Lead title={top ? 'Longest overdue first' : 'Nothing is overdue'}>Measured against how often each one should happen, so weekly routines climb faster than monthly ones.</Lead>
      {top && (
        <section className="r-top" aria-label="Most neglected" style={toneVar(tone(top, today))}>
          <Icon size={40} strokeWidth={1.3} aria-hidden />
          <button className="r-name" onClick={() => store.setOpened({ kind: 'routine', id: top.id })}><b>{top.name}</b><span>{where(top)}</span></button>
          <span className="m tone">{agoText(top, today)}</span>
          <MoveButtons r={top} store={store} today={today} />
        </section>
      )}
      <div>
        {sorted.length > 0 && <p className="sub" style={{ margin: '0 0 8px', fontSize: 12 }}>The line across each bar marks when it was due.</p>}
        {sorted.filter((r) => r !== top).map((r) => (
          <div key={r.id} className="r-line" style={toneVar(tone(r, today))}>
            <Tick r={r} store={store} today={today} />
            <button className="r-name" onClick={() => store.setOpened({ kind: 'routine', id: r.id })}><b>{r.name}</b><span>{where(r)}</span></button>
            <div className="r-bar" aria-hidden><i style={{ width: `${Math.min(100, (neglect(r, today) / SCALE) * 100)}%` }} /><u style={{ left: `${100 / SCALE}%` }} /></div>
            <span className="m tone">{agoText(r, today)}</span>
          </div>
        ))}
        {!sorted.length && <div className="empty">No routines yet. Add one above.</div>}
      </div>
    </>
  );
}

function MoveButtons({ r, store, today }: ScreenProps & { r: Routine }) {
  const from = routineDueIn(r, today) > 0 ? addDays(today, routineDueIn(r, today)) : today;
  return (
    <div className="r-move">
      <button className="btn p" onClick={() => void store.toggle(r.id)}>{r.lastDoneOn === today ? 'Not done' : 'Done today'}</button>
      <button className="btn" onClick={() => store.move(r.id, addDays(from, 3), `Snoozed: ${r.name}`)}>Snooze 3 days</button>
      <button className="btn" onClick={() => store.move(r.id, skipTo(r, today), `Skipped: ${r.name}`)}>Skip this time</button>
    </div>
  );
}

// Late routines wait under today. Dragging a card, or Alt+left/right on it, moves it to that day.
function NextDays({ store, today }: ScreenProps) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i));
  const column = (r: Routine) => Math.max(0, routineDueIn(r, today));
  const soon = store.routines.filter((r) => column(r) < 7).sort(worstFirst(today));
  const now = soon.filter((r) => column(r) === 0).length;
  const moveTo = (r: Routine, to: number) => { if (to !== column(r) && to >= 0 && to < 7) store.move(r.id, days[to]!, `Moved ${r.name} to ${day(days[to]!, { weekday: 'long' })}`); };
  return (
    <>
      <Lead title={now ? `${now} today, ${soon.length - now} more this week` : `Nothing today, ${soon.length} this week`}>Late routines wait under today. Drag a card to another day to move it.</Lead>
      <div className="r-days">
        {days.map((d, i) => (
          <section key={d} className="r-day" data-day={i} aria-label={day(d, { weekday: 'long', day: 'numeric', month: 'long' })}>
            <div className="r-day-head"><span className="m">{Number(d.slice(8))}</span><span className="sub">{i ? day(d, { weekday: 'short' }) : 'Today'}</span></div>
            {soon.filter((r) => column(r) === i).map((r) => (
              <div key={r.id} className="r-card" style={toneVar(tone(r, today))} onPointerDown={(e) => startDrag(e, { zone: '.r-day', onDrop: (target) => { if (target) moveTo(r, Number(target.dataset.day)); } })}>
                <button className="r-name" aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight" onClick={() => store.setOpened({ kind: 'routine', id: r.id })}
                  onKeyDown={(e) => { const dir = altArrow(e); if (dir === 'left' || dir === 'right') { e.preventDefault(); moveTo(r, i + (dir === 'left' ? -1 : 1)); } }}>{r.name}</button>
                <div>
                  <span className={routineDueIn(r, today) < 0 ? 'tone' : 'sub'}>{routineDueIn(r, today) < 0 ? dueText(r, today) : store.areas.find((a) => a.id === r.areaId)?.name}</span>
                  <Tick r={r} store={store} today={today} />
                </div>
              </div>
            ))}
          </section>
        ))}
      </div>
    </>
  );
}

export function RoutinePanel({ store, today }: ScreenProps) {
  const { opened } = store;
  const routine = opened?.kind === 'routine' && store.routines.find((r) => r.id === opened.id);
  const area = opened?.kind === 'area' && store.areas.find((a) => a.id === opened.id);
  if (!routine && !area) return null;
  return (
    <aside className="panel" data-open aria-label={routine ? 'Edit routine' : 'Edit area'}>
      <div className="inner">
        <div style={{ display: 'flex', alignItems: 'center' }}>
          <span className="lab" style={{ flex: 1 }}>{routine ? 'Edit routine' : 'Edit area'}</span>
          <button className="btn g sm icon" aria-label="Close" onClick={() => store.setOpened(null)}><X size={16} /></button>
        </div>
        {routine && <RoutineEditor key={routine.id} r={routine} store={store} today={today} />}
        {area && <AreaEditor key={area.id} area={area} store={store} />}
      </div>
    </aside>
  );
}

function NameInput({ value, label, max, onSave }: { value: string; label: string; max: number; onSave: (v: string) => void }) {
  const [name, setName] = useState(value);
  return (
    <input className="title-input" aria-label={label} value={name} maxLength={max} onChange={(e) => setName(e.target.value)}
      onBlur={() => { if (!name.trim()) setName(value); else if (name.trim() !== value) onSave(name.trim()); }}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
  );
}

const Pill = ({ on, pick, children }: { on: boolean; pick: () => void; children: React.ReactNode }) => <button className="pill" aria-pressed={on} onClick={pick}>{children}</button>;

function AreaEditor({ area, store }: { area: RoutineArea; store: RoutineStore }) {
  return (
    <>
      <NameInput label="Area name" value={area.name} max={40} onSave={(name) => store.updateArea(area.id, { name })} />
      <div className="field-row" role="group" aria-label="Icon">
        <span className="lab">Icon</span>
        <div className="r-icons">
          {AREA_ICONS.map((key) => { const Icon = ICONS[key]; return <button key={key} aria-label={key} title={key} aria-pressed={area.icon === key} onClick={() => store.updateArea(area.id, { icon: key })}><Icon size={24} strokeWidth={1.5} /></button>; })}
        </div>
      </div>
      <button className="btn" style={{ color: 'var(--bad-text)', alignSelf: 'flex-start' }} onClick={() => store.removeArea(area.id)}><Trash2 size={14} /> Delete area</button>
      <span className="sub" style={{ fontSize: 12 }}>Its routines stay, under “No area”.</span>
    </>
  );
}

function RoutineEditor({ r, store, today }: ScreenProps & { r: Routine }) {
  const save = (p: Parameters<RoutineStore['update']>[1]) => store.update(r.id, p);
  const every = splitEvery(r.everyDays);
  const [unit, setUnit] = useState<EveryUnit>(every.unit);
  const [count, setCount] = useState(String(every.n));
  const [log, setLog] = useState<IsoDate[]>([]);
  useEffect(() => {
    let stale = false;
    void api<{ days: IsoDate[] }>(`/routines/${r.id}/log`).then((l) => { if (!stale) setLog(l.days); }).catch(() => {});
    return () => { stale = true; };
  }, [r.id, r.lastDoneOn]);

  const saveEvery = (n: string, u: EveryUnit) => {
    setCount(n);
    setUnit(u);
    const days = Number(n) * UNIT_DAYS[u];
    if (Number.isInteger(days) && days >= 1 && days <= 365) save({ everyDays: days });
  };
  const toggleDay = (d: number) => {
    const next = r.weekdays!.includes(d) ? r.weekdays!.filter((x) => x !== d) : [...r.weekdays!, d].sort();
    if (next.length) save({ weekdays: next });
  };
  const max = Math.floor(365 / UNIT_DAYS[unit]);

  return (
    <>
      <NameInput label="Routine name" value={r.name} max={120} onSave={(name) => save({ name })} />
      <div className="field-row" role="group" aria-label="Area">
        <span className="lab">Area</span>
        <div className="pills">{store.areas.map((a) => <Pill key={a.id} on={r.areaId === a.id} pick={() => save({ areaId: r.areaId === a.id ? null : a.id })}>{a.name}</Pill>)}</div>
        <AddLine label="New area for this" placeholder="New area" onAdd={async (name) => { const areaId = await store.addArea(name); if (areaId) save({ areaId }); return areaId; }} />
      </div>
      <div className="field-row" role="group" aria-label="Comes back">
        <span className="lab">Comes back</span>
        <div className="pills">
          <Pill on={!r.weekdays && !r.monthDay} pick={() => save({ weekdays: null, monthDay: null })}>After last done</Pill>
          <Pill on={!!r.weekdays} pick={() => save({ weekdays: r.weekdays ?? [weekday(today)], monthDay: null })}>On weekdays</Pill>
          <Pill on={!!r.monthDay} pick={() => save({ weekdays: null, monthDay: r.monthDay ?? Number(today.slice(8)) })}>Day of the month</Pill>
        </div>
        {r.weekdays ? (
          <div className="pills">{DAY_NAMES.map((name, d) => <Pill key={d} on={r.weekdays!.includes(d)} pick={() => toggleDay(d)}>{name.slice(0, 3)}</Pill>)}</div>
        ) : r.monthDay ? (
          <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>On day
            <select className="field" value={r.monthDay} onChange={(e) => save({ monthDay: Number(e.target.value) })}>{Array.from({ length: 31 }, (_, i) => <option key={i}>{i + 1}</option>)}</select>
          </label>
        ) : (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span>Every</span>
            <input className="field" type="number" min={1} max={max} style={{ width: 70 }} aria-label="How many" value={count} aria-invalid={!(Number(count) >= 1 && Number(count) <= max) || undefined} onChange={(e) => saveEvery(e.target.value, unit)} />
            <select className="field" aria-label="Unit" value={unit} onChange={(e) => saveEvery(count, e.target.value as EveryUnit)}>{Object.keys(UNIT_DAYS).map((u) => <option key={u}>{u}</option>)}</select>
          </div>
        )}
        <span className="sub" style={{ fontSize: 12 }}>{dueText(r, today).replace(/^./, (c) => c.toUpperCase())}.{unit === 'months' && !r.weekdays && !r.monthDay ? ' A month counts as 30 days.' : ''}</span>
      </div>
      <div className="field-row">
        <span className="lab">Last times done</span>
        {log.map((d, i) => (
          <div key={d} style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>{day(d, { day: 'numeric', month: 'long', year: d.slice(0, 4) === today.slice(0, 4) ? undefined : 'numeric' })}</span>
            <span className="sub">{i ? `${plural(daysBetween(d, log[i - 1]!), 'day')} before that` : agoText({ ...r, lastDoneOn: d }, today)}</span>
          </div>
        ))}
        {!log.length && <span className="sub">Not done yet.</span>}
      </div>
      <MoveButtons r={r} store={store} today={today} />
      <button className="btn g" style={{ color: 'var(--bad-text)', alignSelf: 'flex-start' }} onClick={() => store.remove(r.id)}><Trash2 size={14} /> Delete routine</button>
    </>
  );
}
