'use client';
import { useEffect, useState } from 'react';
import { Check, ExternalLink, Trash2 } from 'lucide-react';
import { addDays, daysBetween, learningKind, studyStreak, weekOf, type IsoDate, type LearningItem, type LearningKind, type LearningTopic } from '@lifeos/shared';
import { api } from '@/lib/client-api';
import { removeLater } from '@/lib/undo';
import '../life.css';
import { useOpen } from '@/lib/open';
import { useToday } from '@/lib/today';
import { Toast } from '@/components/Toast';
import { TabPill } from '@/components/TabPill';
import { useKept } from '@/lib/kept';

interface Data { items: LearningItem[]; days: { itemId: string; date: IsoDate }[]; topics: LearningTopic[]; targetRole: string | null; studyDaysGoal: number }
const KIND_TABS: { id: LearningKind; label: string }[] = [{ id: 'course', label: 'Courses' }, { id: 'video', label: 'Videos' }, { id: 'book', label: 'Books' }];
const COLUMNS: { id: LearningTopic['column']; label: string }[] = [{ id: 'now', label: 'Now' }, { id: 'next', label: 'Next' }, { id: 'later', label: 'Later' }, { id: 'done', label: 'Learned' }];

export default function LearningPage() {
  const today = useToday();
  const [data, setData] = useState<Data | null>(null);
  const [tab, setTab] = useKept<LearningKind>('learning.tab', 'course');
  const [draft, setDraft] = useState('');
  const [topicDraft, setTopicDraft] = useState('');
  const [dragging, setDragging] = useState<string | null>(null);
  const [notice, setNotice] = useState('');

  useEffect(() => { api<Data>('/learning').then(setData, (e) => setNotice(e.message)); }, []);
  useOpen(!!today && !!data, (id) => setTab((t) => data?.items.find((i) => i.id === id)?.kind ?? t));
  if (!today || !data) return null;

  async function run(request: () => Promise<void>) {
    try { await request(); } catch (e) { setNotice(e instanceof Error ? e.message : 'That did not save'); }
  }
  const patch = (p: Partial<Data> | ((d: Data) => Partial<Data>)) => setData((d) => (d ? { ...d, ...(typeof p === 'function' ? p(d) : p) } : d));
  const daysOf = (id: string) => new Set(data.days.filter((d) => d.itemId === id).map((d) => d.date));
  const updateItem = (id: string, body: Partial<LearningItem>) => run(async () => {
    const row = await api<LearningItem>(`/learning/items/${id}`, { method: 'PATCH', body });
    patch({ items: data.items.map((i) => (i.id === id ? row : i)) });
  });
  const toggleToday = (item: LearningItem) => run(async () => {
    const worked = !daysOf(item.id).has(today);
    await api(`/learning/items/${item.id}/days`, { method: 'PUT', body: { date: today, worked } });
    patch({
      days: worked ? [...data.days, { itemId: item.id, date: today }] : data.days.filter((d) => !(d.itemId === item.id && d.date === today)),
      items: worked && item.status === 'saved' ? data.items.map((i) => (i.id === item.id ? { ...i, status: 'active' } : i)) : data.items,
    });
  });
  const guess = draft.trim() ? learningKind(draft) : null;
  const add = (e: React.FormEvent) => {
    e.preventDefault();
    if (!guess) return;
    void run(async () => {
      let title = draft.trim();
      if (guess.url) { try { const u = new URL(guess.url); title = decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() ?? u.hostname).replace(/[-_]+/g, ' '); } catch { /* keep the link */ } }
      const row = await api<LearningItem>('/learning/items', { method: 'POST', body: { id: crypto.randomUUID(), title: title.slice(0, 200) || draft.trim(), ...guess } });
      patch({ items: [...data.items, row] });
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

  return (
    <div className="split">
      <div className="split-main life">
        <h1>Learning</h1>
        <label className="w-row" style={{ maxWidth: 520, flexWrap: 'nowrap' }}>
          <span className="lab">Working towards</span>
          <input className="field" style={{ flex: 1, minWidth: 0 }} defaultValue={data.targetRole ?? ''} placeholder="set a target role" aria-label="Target role"
            onBlur={(e) => e.target.value !== (data.targetRole ?? '') && void run(async () => { const r = await api<{ targetRole: string | null }>('/learning/prefs', { method: 'PUT', body: { targetRole: e.target.value.trim() || null } }); patch({ targetRole: r.targetRole }); })} />
        </label>

        <section className="card" aria-labelledby="h-now">
          <h2 id="h-now" className="lab">Working on now · {active.length} <span className="sub" style={{ textTransform: 'none', letterSpacing: 0 }}>· a square is a day you worked on it, last 4 weeks</span></h2>
          {active.map((i) => {
            const days = daysOf(i.id);
            const streak = studyStreak(days, today);
            return (
              <div key={i.id} className="w-row" style={{ borderBottom: '1px solid var(--surface0)', paddingBottom: 8 }}>
                <span className="w-title">{i.title}<br /><span className="sub" style={{ fontSize: 12 }}>{[i.provider, i.topic, streak ? `${streak}-day streak` : null].filter(Boolean).join(' · ')}</span></span>
                <span className="dots" role="img" aria-label={`${[...days].filter((d) => d >= last28[0]!).length} days in the last 4 weeks`} style={{ maxWidth: 220 }}>
                  {last28.map((d) => <i key={d} data-on={days.has(d) || undefined} data-today={d === today || undefined} />)}
                </span>
                <button className="btn sm" aria-pressed={days.has(today)} onClick={() => void toggleToday(i)}>{days.has(today) ? <><Check size={13} /> Worked on it today</> : 'I worked on it today'}</button>
              </div>
            );
          })}
          {!active.length && <span className="sub">Nothing in progress. Start something from your library below.</span>}
        </section>

        {data.items.length > 0 && (
          <section className="card" aria-labelledby="h-week">
            <h2 id="h-week" className="lab">This week</h2>
            <div className="w-row" style={{ gap: 20 }}>
              <span><span className="m" style={{ fontSize: 26, fontWeight: 600 }}>{weekN}</span> <span className="sub">of {data.studyDaysGoal} study days</span></span>
              <div className="dots" aria-hidden>{week.map((d) => <i key={d} style={{ width: 24, height: 24 }} data-on={studied.has(d) || undefined} data-today={d === today || undefined} />)}</div>
              <label className="w-row" style={{ fontSize: 12.5 }}>Goal per week
                <select className="field" value={data.studyDaysGoal} onChange={(e) => void run(async () => { const r = await api<{ studyDaysGoal: number }>('/learning/prefs', { method: 'PUT', body: { studyDaysGoal: Number(e.target.value) } }); patch({ studyDaysGoal: r.studyDaysGoal }); })}>
                  {[1, 2, 3, 4, 5, 6, 7].map((n) => <option key={n} value={n}>{n} days</option>)}
                </select>
              </label>
            </div>
            {stale.length > 0 && <span className="lab">Needs a nudge</span>}
            {stale.map(({ i, last }) => <div key={i.id} className="w-row"><span className="w-title">{i.title}</span><span className="meta">{last ? `${daysBetween(last, today)} d ago` : 'not started'}</span></div>)}
            <span className="sub" style={{ fontSize: 12 }}>You record what you did. A YouTube playlist can fill the library, from Settings → Connections.</span>
          </section>
        )}

        <section className="card" aria-labelledby="h-lib">
          <div className="w-row">
            <h2 id="h-lib" className="lab" style={{ flex: 1 }}>Library</h2>
            <div role="tablist" aria-label="Library" className="pills"><TabPill />{KIND_TABS.map((t) => <button key={t.id} role="tab" className="pill" aria-selected={tab === t.id} onClick={() => setTab(t.id)}>{t.label} <span className="m">{data.items.filter((i) => i.kind === t.id).length}</span></button>)}</div>
          </div>
          {rows.map((i) => (
            <div key={i.id} data-id={i.id} className="w-row">
              <button className="tick" aria-label={`${i.status === 'done' ? 'Not finished' : 'Finished'}: ${i.title}`} aria-pressed={i.status === 'done'} style={{ borderColor: 'var(--green)', background: i.status === 'done' ? 'var(--green)' : 'transparent' }}
                onClick={() => void updateItem(i.id, { status: i.status === 'done' ? 'active' : 'done' })}>{i.status === 'done' && <Check size={13} strokeWidth={3} />}</button>
              <span className="w-title" style={i.status === 'done' ? { color: 'var(--muted)', textDecoration: 'line-through' } : undefined}>{i.title} {i.url && <a href={i.url} target="_blank" rel="noreferrer noopener" aria-label={`Open ${i.title}`}><ExternalLink size={12} /></a>}<br /><span className="sub" style={{ fontSize: 12 }}>{[i.provider, i.status === 'saved' ? 'saved' : i.status === 'active' ? 'in progress' : 'finished'].filter(Boolean).join(' · ')}</span></span>
              <label><span className="sr-only">Topic of {i.title}</span><input className="field" style={{ width: 120, height: 30 }} defaultValue={i.topic ?? ''} placeholder="topic" onBlur={(e) => e.target.value !== (i.topic ?? '') && void updateItem(i.id, { topic: e.target.value.trim() || null })} /></label>
              {i.status === 'saved' && <button className="btn sm" onClick={() => void updateItem(i.id, { status: 'active' })}>Start</button>}
              <button className="btn g i" aria-label={`Delete ${i.title}`} onClick={() => removeLater(i.title, () => patch((d) => ({ items: d.items.filter((x) => x.id !== i.id) })), () => patch((d) => ({ items: [...d.items.filter((x) => x.id !== i.id), i] })), () => api(`/learning/items/${i.id}`, { method: 'DELETE' }))}><Trash2 size={14} /></button>
            </div>
          ))}
          {!rows.length && <span className="sub">Nothing here.</span>}
          <form className="w-row" onSubmit={add}>
            <label style={{ flex: 1 }}><span className="sr-only">Add to library</span><input className="field" style={{ width: '100%' }} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Paste a course or YouTube link, or type a book title" /></label>
            {guess && <span className="chip pop">{guess.kind}{guess.provider ? ` · ${guess.provider}` : ''}</span>}
            <button className="btn" type="submit">Add</button>
          </form>
        </section>

        <section className="card" aria-labelledby="h-topics">
          <h2 id="h-topics" className="lab">Topics to learn · drag between columns</h2>
          <div className="cols4">
            {COLUMNS.map((c) => {
              const list = data.topics.filter((t) => t.column === c.id);
              return (
                <div key={c.id} className="col" role="group" aria-label={c.label} onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => { e.preventDefault(); const id = dragging; setDragging(null); if (id) void run(async () => { const row = await api<LearningTopic>(`/learning/topics/${id}`, { method: 'PATCH', body: { column: c.id } }); patch({ topics: data.topics.map((t) => (t.id === id ? row : t)) }); }); }}>
                  <b>{c.label} <span className="m sub">{list.length}</span></b>
                  {list.map((t) => (
                    <div key={t.id} className="kcard" draggable onDragStart={() => setDragging(t.id)}>
                      <span>{t.name} <span className="sub" style={{ fontSize: 11.5 }}>{data.items.filter((i) => i.topic?.toLowerCase() === t.name.toLowerCase()).length || ''}</span></span>
                      <label className="sr-only">Move {t.name}<select value={t.column} onChange={(e) => void run(async () => { const row = await api<LearningTopic>(`/learning/topics/${t.id}`, { method: 'PATCH', body: { column: e.target.value } }); patch({ topics: data.topics.map((x) => (x.id === t.id ? row : x)) }); })}>{COLUMNS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select></label>
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
          <form onSubmit={(e) => { e.preventDefault(); if (!topicDraft.trim()) return; void run(async () => { const row = await api<LearningTopic>('/learning/topics', { method: 'POST', body: { id: crypto.randomUUID(), name: topicDraft.trim() } }); patch({ topics: [...data.topics, row] }); setTopicDraft(''); }); }}>
            <label><span className="sr-only">Add a topic</span><input className="field" style={{ width: '100%' }} value={topicDraft} onChange={(e) => setTopicDraft(e.target.value)} placeholder="Add a topic, lands in Next" /></label>
          </form>
        </section>
      </div>
      <Toast notice={notice} onClose={() => setNotice('')} />
    </div>
  );
}
