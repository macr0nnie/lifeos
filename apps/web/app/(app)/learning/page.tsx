'use client';
import { useEffect, useState } from 'react';
import { BellRing, CalendarCheck, Check, ExternalLink, Flame, GraduationCap, Library, Pause, Shapes, Trash2 } from 'lucide-react';
import { addDays, daysBetween, learningKind, studyStreak, weekday, weekOf, type IsoDate, type LearningItem, type LearningKind, type LearningTopic } from '@lifeos/shared';
import { showDate } from '@/lib/dates';
import { api } from '@/lib/client-api';
import { saver, shownFirst } from '@/lib/save';
import { altArrow, startDrag } from '@/lib/drag';
import { removeLater } from '@/lib/undo';
import '../life.css';
import { PageWidgets } from '../PageWidgets';
import { CustomizeLink } from '../layouts';
import { useOpen } from '@/lib/open';
import { useToday } from '@/lib/today';
import { CardHead } from '@/components/CardHead';
import { InlineTitle } from '@/components/InlineTitle';
import { PageLoad } from '@/components/PageLoad';
import { Empty } from '@/components/Empty';
import { LongList } from '@/components/LongList';
import { Toast } from '@/components/Toast';
import { TabPill } from '@/components/TabPill';
import { useKept } from '@/lib/kept';

interface Data { items: LearningItem[]; days: { itemId: string; date: IsoDate }[]; topics: LearningTopic[]; targetRole: string | null; studyDaysGoal: number }
const KIND_TABS: { id: LearningKind; label: string }[] = [{ id: 'course', label: 'Courses' }, { id: 'video', label: 'Videos' }, { id: 'book', label: 'Books' }];
const COLUMNS: { id: LearningTopic['column']; label: string }[] = [{ id: 'now', label: 'Now' }, { id: 'next', label: 'Next' }, { id: 'later', label: 'Later' }, { id: 'done', label: 'Learned' }];

const COLUMN_COLOR = { now: 'blue', next: 'lavender', later: 'overlay1', done: 'green' };
const TOPIC_COLORS = ['blue', 'teal', 'peach', 'pink', 'mauve', 'yellow', 'green', 'sapphire'];
/** The same topic keeps its colour everywhere on the page. */
const topicColor = (name: string) => `var(--${TOPIC_COLORS[[...name.toLowerCase()].reduce((n, c) => n + c.charCodeAt(0), 0) % TOPIC_COLORS.length]})`;
const dayName = (d: IsoDate) => showDate(d, { weekday: 'short', day: 'numeric', month: 'short' });
const tint = (color: string) => ({ '--c': color }) as React.CSSProperties;

export default function LearningPage() {
  const today = useToday();
  const [data, setData] = useState<Data | null>(null);
  const [tab, setTab] = useKept<LearningKind>('learning.tab', 'course');
  const [draft, setDraft] = useState('');
  const [topicDraft, setTopicDraft] = useState('');
  const [picking, setPicking] = useState<string | null>(null); // the course whose days can be tapped
  const [notice, setNotice] = useState('');

  useEffect(() => { api<Data>('/learning').then(setData, (e) => setNotice(e.message)); }, []);
  useOpen(!!today && !!data, (id) => setTab((t) => data?.items.find((i) => i.id === id)?.kind ?? t));
  if (!today || !data) return <PageLoad title="Learning" problem={notice} />;

  const run = saver(setNotice);
  const patch = (p: Partial<Data> | ((d: Data) => Partial<Data>)) => setData((d) => (d ? { ...d, ...(typeof p === 'function' ? p(d) : p) } : d));
  const daysOf = (id: string) => new Set(data.days.filter((d) => d.itemId === id).map((d) => d.date));
  const updateItem = (id: string, body: Partial<LearningItem>) => run(async () => {
    const row = await api<LearningItem>(`/learning/items/${id}`, { method: 'PATCH', body });
    patch((d) => ({ items: d.items.map((i) => (i.id === id ? row : i)) }));
  });
  const updateTopic = (id: string, body: Partial<LearningTopic>) => run(async () => {
    const row = await api<LearningTopic>(`/learning/topics/${id}`, { method: 'PATCH', body });
    patch((d) => ({ topics: d.topics.map((t) => (t.id === id ? row : t)) }));
  });
  const removeTopic = (t: LearningTopic) => removeLater(t.name, () => patch((d) => ({ topics: d.topics.filter((x) => x.id !== t.id) })), () => patch((d) => ({ topics: [...d.topics.filter((x) => x.id !== t.id), t] })), () => api(`/learning/topics/${t.id}`, { method: 'DELETE' }));
  const toggleDay = (item: LearningItem, date: IsoDate) => run(async () => {
    const worked = !daysOf(item.id).has(date);
    const show = (on: boolean) => patch((d) => ({ days: [...d.days.filter((x) => !(x.itemId === item.id && x.date === date)), ...(on ? [{ itemId: item.id, date }] : [])] }));
    await shownFirst(() => show(worked), () => api(`/learning/items/${item.id}/days`, { method: 'PUT', body: { date, worked } }), () => show(!worked));
  });
  const guess = draft.trim() ? learningKind(draft) : null;
  const add = (e: React.FormEvent) => {
    e.preventDefault();
    if (!guess) return;
    void run(async () => {
      let title = draft.trim();
      if (guess.provider === 'YouTube') title = 'YouTube video'; // its address holds no name
      else if (guess.url) { try { const u = new URL(guess.url); title = decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() ?? u.hostname).replace(/[-_]+/g, ' '); } catch { /* keep the link */ } }
      const row = await api<LearningItem>('/learning/items', { method: 'POST', body: { id: crypto.randomUUID(), title: title.slice(0, 200) || draft.trim(), ...guess } });
      patch((d) => ({ items: [...d.items, row] }));
      setTab(row.kind);
      setDraft('');
    });
  };

  const active = data.items.filter((i) => i.status === 'active');
  const last28 = Array.from({ length: 28 }, (_, i) => addDays(today, i - 27));
  const week = weekOf(today);
  const studied = new Set(data.days.map((d) => d.date));
  const weekN = week.filter((d) => studied.has(d)).length;
  const stale = active.map((i) => ({ i, last: [...daysOf(i.id)].sort().pop() })).filter((x) => !x.last || daysBetween(x.last, today) >= 7);
  const rows = data.items.filter((i) => i.kind === tab);

  const parts = {
    add: (
        <form className="capture-box" onSubmit={add}>
          <label>
            <span aria-hidden className="blank-check" /><span className="sr-only">Add to library</span>
            <input id="new-learning" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Paste a course or YouTube link, or type a book title" />
            <button className="btn p" type="submit">Add</button>
          </label>
          {guess && <div className="pills"><span className="chip pop">{guess.kind}{guess.provider ? ` · ${guess.provider}` : ''}</span></div>}
        </form>
    ),
    now: (
        <section className="card" aria-labelledby="h-now">
          <CardHead id="h-now" icon={GraduationCap} color="blue" title="Working on now" note="a square is a day you worked on it, last 4 weeks" />
          <div className="courses">
            <LongList items={active}>{(i) => {
              const days = daysOf(i.id);
              const streak = studyStreak(days, today);
              const last = [...days].sort().pop();
              return (
                <article key={i.id} className="course" aria-label={i.title} style={tint(i.topic ? topicColor(i.topic) : 'var(--blue)')}>
                  <span className="course-meta">{i.provider && <span className="chip tint">{i.provider}</span>}<span className="sub">{i.topic}</span>{streak > 0 && <span className="streak"><Flame size={13} aria-hidden /> {streak}-day streak</span>}</span>
                  <b className="two-lines">{i.title}</b>
                  {picking === i.id ? (
                    <div className="day-picks" role="group" aria-label={`Days you worked on ${i.title}`}>
                      {last28.slice(0, 7).map((d) => <span key={d} aria-hidden>{'MTWTFSS'[weekday(d)]}</span>)}
                      {last28.map((d) => <button key={d} aria-label={dayName(d)} aria-pressed={days.has(d)} data-today={d === today || undefined} onClick={() => void toggleDay(i, d)}>{Number(d.slice(8))}</button>)}
                    </div>
                  ) : (
                    <span className="dots" role="img" aria-label={`${[...days].filter((d) => d >= last28[0]!).length} days in the last 4 weeks`}>
                      {last28.map((d) => <i key={d} title={dayName(d)} data-on={days.has(d) || undefined} data-today={d === today || undefined} />)}
                    </span>
                  )}
                  <span className="course-foot"><span className="sub">{!last ? 'not started yet' : last === today ? 'last: today' : last === addDays(today, -1) ? 'last: yesterday' : `last: ${daysBetween(last, today)} days ago`}</span>
                    <button className="btn g sm" aria-label={picking === i.id ? 'Done picking days' : `Pick other days for ${i.title}`} onClick={() => setPicking(picking === i.id ? null : i.id)}>{picking === i.id ? 'Done' : 'Other days'}</button>
                    <button className="btn sm" aria-pressed={days.has(today)} onClick={() => void toggleDay(i, today)}>{days.has(today) ? <><Check size={13} /> Worked on it today</> : 'I worked on it today'}</button></span>
                </article>
              );
            }}</LongList>
          </div>
          {!active.length && <span className="sub">Nothing in progress. Start something from your library below.</span>}
        </section>
    ),
    week: data.items.length > 0 && (
          <section className="card" aria-labelledby="h-week">
            <CardHead id="h-week" icon={CalendarCheck} color="green" title="This week" note={weekN >= data.studyDaysGoal ? 'Goal met' : `${data.studyDaysGoal - weekN} more to hit your goal`} />
            <div className="w-row" style={{ gap: 20 }}>
              <span className="w-title"><span style={{ fontSize: 27, fontWeight: 600 }}>{weekN}</span> <span className="sub">of {data.studyDaysGoal} study days</span></span>
              <label className="w-row" style={{ fontSize: 12.5 }}>Goal per week
                <select className="field" value={data.studyDaysGoal} onChange={(e) => void run(async () => { const r = await api<{ studyDaysGoal: number }>('/learning/prefs', { method: 'PUT', body: { studyDaysGoal: Number(e.target.value) } }); patch({ studyDaysGoal: r.studyDaysGoal }); })}>
                  {[1, 2, 3, 4, 5, 6, 7].map((n) => <option key={n} value={n}>{n} {n === 1 ? 'day' : 'days'}</option>)}
                </select>
              </label>
            </div>
            <div className="study-week" aria-hidden>{week.map((d, i) => <span key={d}><i data-on={studied.has(d) || undefined} data-today={d === today || undefined}>{studied.has(d) && <Check size={14} strokeWidth={3} />}</i>{'MTWTFSS'[i]}</span>)}</div>
            {stale.length > 0 && <b className="nudge"><BellRing size={14} aria-hidden /> Needs a nudge</b>}
            {stale.map(({ i, last }) => <div key={i.id} className="w-row"><span className="w-title">{i.title}</span><span className="meta">{last ? `${daysBetween(last, today)} days ago` : 'not started'}</span></div>)}
            <span className="sub" style={{ fontSize: 12 }}>You record what you did. A YouTube playlist can fill the library, from Settings → Connections.</span>
          </section>
        ),
    library: (
        <section className="card" aria-labelledby="h-lib">
          <CardHead id="h-lib" icon={Library} color="mauve" title="Library">
            <div role="tablist" aria-label="Library" className="pills seg-group"><TabPill />{KIND_TABS.map((t) => <button key={t.id} role="tab" className="pill" aria-selected={tab === t.id} onClick={() => setTab(t.id)}>{t.label} <span className="m">{data.items.filter((i) => i.kind === t.id).length}</span></button>)}</div>
          </CardHead>
          <LongList key={tab} items={rows}>{(i) => (
            <div key={i.id} data-id={i.id} className="w-row lib-row">
              <button className="tick" aria-label={`${i.status === 'done' ? 'Not finished' : 'Finished'}: ${i.title}`} aria-pressed={i.status === 'done'} style={{ borderColor: 'var(--green)', background: i.status === 'done' ? 'var(--green)' : 'transparent' }}
                onClick={() => void updateItem(i.id, { status: i.status === 'done' ? 'active' : 'done' })}>{i.status === 'done' && <Check size={13} strokeWidth={3} />}</button>
              <span className="w-title" style={i.status === 'done' ? { color: 'var(--muted)', textDecoration: 'line-through' } : undefined}><InlineTitle className="two-lines" value={i.title} label={`Rename ${i.title}`} onSave={(title) => void updateItem(i.id, { title })} /> {i.url && <a href={i.url} target="_blank" rel="noreferrer noopener" aria-label={`Open ${i.title}`}><ExternalLink size={12} /></a>}<br /><span className="sub" style={{ fontSize: 12 }}>{[i.provider, i.status === 'saved' ? 'saved' : i.status === 'active' ? 'in progress' : 'finished'].filter(Boolean).join(' · ')}</span></span>
              <label><span className="sr-only">Topic of {i.title}</span><input className="field" style={{ width: 150, height: 40 }} defaultValue={i.topic ?? ''} placeholder="topic" onBlur={(e) => e.target.value !== (i.topic ?? '') && void updateItem(i.id, { topic: e.target.value.trim() || null })} /></label>
              {i.status === 'saved' && <button className="btn sm" onClick={() => void updateItem(i.id, { status: 'active' })}>Start</button>}
              {i.status === 'active' && <button className="btn g sm" aria-label={`Pause ${i.title}`} onClick={() => void updateItem(i.id, { status: 'saved' })}><Pause size={13} /> Pause</button>}
              <button className="btn g i" aria-label={`Delete ${i.title}`} onClick={() => removeLater(i.title, () => patch((d) => ({ items: d.items.filter((x) => x.id !== i.id) })), () => patch((d) => ({ items: [...d.items.filter((x) => x.id !== i.id), i] })), () => api(`/learning/items/${i.id}`, { method: 'DELETE' }))}><Trash2 size={14} /></button>
            </div>
          )}</LongList>
          {!data.items.length && <Empty start="Add the first one" field="new-learning">Courses, videos and books you want to learn from are kept here.</Empty>}
          {data.items.length > 0 && !rows.length && <span className="sub">{tab === 'course' ? 'Paste a course link above to keep it here.' : tab === 'video' ? 'Paste a YouTube link above to keep it here.' : 'Type a book title above to keep it here.'}</span>}
        </section>
    ),
    topics: (
        <section className="banded" aria-labelledby="h-topics">
          <CardHead id="h-topics" icon={Shapes} color="teal" title="Topics to learn" note={<span className="mouse-hint">drag between columns</span>} />
          <div className="cols4">
            {COLUMNS.map((c) => {
              const list = data.topics.filter((t) => t.column === c.id);
              return (
                <div key={c.id} className="col" data-column={c.id} role="group" aria-label={c.label}>
                  <b className="col-head"><i className="dot" style={{ background: `var(--${COLUMN_COLOR[c.id]})` }} />{c.label} <span className="m sub">{list.length}</span></b>
                  {list.map((t) => {
                    const saved = data.items.filter((i) => i.topic?.toLowerCase() === t.name.toLowerCase()).length;
                    return (
                      <div key={t.id} className="kcard topic" style={tint(topicColor(t.name))} data-item tabIndex={0} aria-label={t.name} aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight"
                        onPointerDown={(e) => startDrag(e, { zone: '[data-column]', onDrop: (to) => { const column = to?.dataset.column as LearningTopic['column'] | undefined; if (column && column !== t.column) void updateTopic(t.id, { column }); } })}
                        onKeyDown={(e) => { const dir = altArrow(e); const to = COLUMNS[COLUMNS.findIndex((x) => x.id === t.column) + (dir === 'right' ? 1 : dir === 'left' ? -1 : 0)]; if (dir) e.preventDefault(); if (to && to.id !== t.column) void updateTopic(t.id, { column: to.id }); }}>
                        <InlineTitle value={t.name} label={`Rename ${t.name}`} onSave={(name) => void updateTopic(t.id, { name: name.slice(0, 80) })} />
                        {saved > 0 && <span className="meta">{saved} saved</span>}
                        <button className="item-x" aria-label={`Delete ${t.name}`} onPointerDown={(e) => e.stopPropagation()} onClick={() => removeTopic(t)}><Trash2 size={14} /></button>
                        <label className="topic-move"><span className="sr-only">Move {t.name}</span><select className="field" value={t.column} onChange={(e) => void updateTopic(t.id, { column: e.target.value as LearningTopic['column'] })}>{COLUMNS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select></label>
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
          <form className="grocery-add band" onSubmit={(e) => { e.preventDefault(); if (!topicDraft.trim()) return; void run(async () => { const row = await api<LearningTopic>('/learning/topics', { method: 'POST', body: { id: crypto.randomUUID(), name: topicDraft.trim() } }); patch((d) => ({ topics: [...d.topics, row] })); setTopicDraft(''); }); }}>
            <input className="field" aria-label="Add a topic" maxLength={80} value={topicDraft} onChange={(e) => setTopicDraft(e.target.value)} placeholder="Add a topic, lands in Next" />
            <button className="btn" type="submit" aria-label="Add the topic">Add</button>
          </form>
        </section>
    ),
  };

  return (
    <div className="split">
      <div className="split-main sheets life">
        <PageWidgets page="learning" title="Learning" parts={parts} head={(
        <header className="page-top"><div>
        <h1>Learning</h1>
        <label className="towards sub">Working towards
          <input defaultValue={data.targetRole ?? ''} placeholder="set a target role" aria-label="Target role"
            onBlur={(e) => e.target.value !== (data.targetRole ?? '') && void run(async () => { const r = await api<{ targetRole: string | null }>('/learning/prefs', { method: 'PUT', body: { targetRole: e.target.value.trim() || null } }); patch({ targetRole: r.targetRole }); })} />
        </label>
        </div><CustomizeLink /></header>
        )} />
      </div>
      <Toast notice={notice} onClose={() => setNotice('')} />
    </div>
  );
}
