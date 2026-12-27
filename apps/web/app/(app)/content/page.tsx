'use client';
import { useEffect, useState } from 'react';
import { Trash2, X } from 'lucide-react';
import {
  addDays, CHECKLIST, CONTENT_STAGES, contentWeeks, parseIdea, type ContentPiece, type ContentStage, type ContentStats,
} from '@lifeos/shared';
import { api } from '@/lib/client-api';
import { removeLater } from '@/lib/undo';
import '../life.css';
import { useOpen } from '@/lib/open';
import { useToday } from '@/lib/today';
import { Details } from '@/components/Details';
import { Toast } from '@/components/Toast';

const STAGE_LABEL: Record<ContentStage, string> = { idea: 'Ideas', making: 'Making', ready: 'Ready', published: 'Published' };
const fmt = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
const STATS: [keyof ContentStats, string][] = [['views', 'Views'], ['likes', 'Likes'], ['comments', 'Comments'], ['subscribers', 'Subscribers gained']];

export default function ContentPage() {
  const today = useToday();
  const [pieces, setPieces] = useState<ContentPiece[] | null>(null);
  const [idea, setIdea] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [notice, setNotice] = useState('');

  useEffect(() => { api<{ pieces: ContentPiece[] }>('/content').then((r) => setPieces(r.pieces), (e) => setNotice(e.message)); }, []);
  useOpen(!!today && !!pieces, setSelected);
  if (!today || !pieces) return null;

  async function run(request: () => Promise<void>) {
    try { await request(); } catch (e) { setNotice(e instanceof Error ? e.message : 'That did not save'); }
  }
  const update = (id: string, body: Partial<ContentPiece>) => run(async () => {
    setPieces((ps) => ps!.map((p) => (p.id === id ? { ...p, ...body } : p)));
    const row = await api<ContentPiece>(`/content/${id}`, { method: 'PATCH', body: body.stage === 'published' ? { ...body, publishedOn: today } : body });
    // Only what the server works out: the rest of a late answer would undo newer edits.
    setPieces((ps) => ps!.map((p) => (p.id === id ? { ...p, publishedOn: row.publishedOn } : p)));
  });
  const add = (e: React.FormEvent) => {
    e.preventDefault();
    if (!idea.trim()) return;
    void run(async () => {
      const row = await api<ContentPiece>('/content', { method: 'POST', body: { id: crypto.randomUUID(), ...parseIdea(idea) } });
      setPieces((ps) => [...ps!, row]);
      setIdea('');
    });
  };

  const sel = pieces.find((p) => p.id === selected);
  const recent = pieces.filter((p) => p.publishedOn && p.publishedOn >= addDays(today, -30));
  const total = (k: keyof ContentStats) => recent.reduce((s, p) => s + (p.stats?.[k] ?? 0), 0);
  const next = pieces.filter((p) => p.stage !== 'published' && p.dueDate && p.dueDate >= today).sort((a, b) => a.dueDate!.localeCompare(b.dueDate!))[0];

  return (
    <div className="split">
      <div className="split-main life">
        <div>
          <h1>Content</h1>
          <div className="sub" style={{ marginTop: 6 }}>{next ? `Next out: ${next.title} · ${fmt(next.dueDate!)}` : 'Nothing scheduled yet. Give a piece a date to plan it.'}</div>
        </div>
        <form className="capture-box" onSubmit={add}>
          <label style={{ display: 'flex' }}><span className="sr-only">New idea</span><input value={idea} onChange={(e) => setIdea(e.target.value)} placeholder="New idea · add “short” or “stream” to set the type" /></label>
          {idea.trim() && <div className="pills"><span className="chip pop">{parseIdea(idea).kind}</span></div>}
        </form>

        <section className="card" aria-labelledby="h-sched">
          <h2 id="h-sched" className="lab">Next four weeks</h2>
          <div className="weeks">
            {contentWeeks(pieces, today).map((w) => (
              <div key={w.start} className="week" data-gap={w.gap || undefined}>
                <b>Week of {fmt(w.start)}</b>
                {w.items.map((p) => <span key={p.title + p.dueDate}><span className="m sub">{fmt(p.dueDate!).split(' ')[0]}</span> {p.title} <span className="sub">· {p.kind}</span></span>)}
                {w.gap && <span style={{ color: 'var(--peach)' }}>No video planned</span>}
              </div>
            ))}
          </div>
        </section>

        {sel && (
          <Details key={sel.id} label="Selected piece">
            <div className="w-row"><span className="chip">{sel.kind}</span><span className="chip">{STAGE_LABEL[sel.stage]}</span><span style={{ flex: 1 }} /><button className="btn g i" aria-label="Close" onClick={() => setSelected(null)}><X size={16} /></button></div>
            <label className="field-row"><span className="sr-only">Title</span><input className="title-input" defaultValue={sel.title} key={sel.id} onBlur={(e) => e.target.value.trim() && e.target.value !== sel.title && void update(sel.id, { title: e.target.value.trim() })} /></label>
            <div className="details-cols">
              <div>
                <label className="field-row">Planned for<input className="field" type="date" value={sel.dueDate ?? ''} onChange={(e) => void update(sel.id, { dueDate: e.target.value || null })} /></label>
                <label className="field-row">Stage<select className="field" value={sel.stage} onChange={(e) => void update(sel.id, { stage: e.target.value as ContentStage })}>{CONTENT_STAGES.map((s) => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}</select></label>
              </div>
              <div>
                {sel.stage !== 'published' ? (
                  <>
                    <span className="lab">Checklist · {sel.checklist.filter(Boolean).length} of {CHECKLIST.length}</span>
                    {CHECKLIST.map((step, i) => (
                      <label key={step} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                        <input type="checkbox" checked={!!sel.checklist[i]} onChange={() => void update(sel.id, { checklist: CHECKLIST.map((_, j) => (j === i ? !sel.checklist[j] : !!sel.checklist[j])) })} />{step}
                      </label>
                    ))}
                    <button className="btn p" onClick={() => void update(sel.id, { stage: CONTENT_STAGES[CONTENT_STAGES.indexOf(sel.stage) + 1] })}>Move to {STAGE_LABEL[CONTENT_STAGES[CONTENT_STAGES.indexOf(sel.stage) + 1]!]}</button>
                  </>
                ) : (
                  <>
                    <span className="lab">Numbers{sel.publishedOn ? ` · out ${fmt(sel.publishedOn)}` : ''}</span>
                    <span className="sub" style={{ fontSize: 12 }}>Enter them about 7 days after it went out.</span>
                    {STATS.map(([k, l]) => (
                      <label key={k} className="field-row">{l}<input className="field m" inputMode="numeric" defaultValue={sel.stats?.[k] ?? ''} key={`${sel.id}${k}`}
                        onBlur={(e) => { const v = e.target.value.trim() === '' ? undefined : Number(e.target.value); if (v === undefined || Number.isInteger(v)) void update(sel.id, { stats: { ...(sel.stats ?? {}), [k]: v } }); }} /></label>
                    ))}
                  </>
                )}
              </div>
            </div>
            <button className="btn g" style={{ alignSelf: 'flex-start' }} onClick={() => { const c = sel; setSelected(null); removeLater(c.title, () => setPieces((ps) => ps && ps.filter((x) => x.id !== c.id)), () => setPieces((ps) => ps && [...ps.filter((x) => x.id !== c.id), c]), () => api(`/content/${c.id}`, { method: 'DELETE' })); }}><Trash2 size={14} /> Delete</button>
          </Details>
        )}

        <section className="card" aria-labelledby="h-pipe">
          <h2 id="h-pipe" className="lab">Pipeline · drag a card to its next stage</h2>
          <div className="cols4">
            {CONTENT_STAGES.map((stage) => {
              const cards = pieces.filter((p) => p.stage === stage);
              return (
                <div key={stage} className="col" role="group" aria-label={STAGE_LABEL[stage]} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); if (dragging) void update(dragging, { stage }); setDragging(null); }}>
                  <b>{STAGE_LABEL[stage]} <span className="m sub">{cards.length}</span></b>
                  {cards.map((p) => (
                    <button key={p.id} className="kcard" draggable aria-current={selected === p.id} onDragStart={() => setDragging(p.id)} onClick={() => setSelected(p.id)}>
                      <span className="sub" style={{ fontSize: 11.5 }}>{p.kind}{p.dueDate ? ` · ${fmt(p.dueDate)}` : ''}</span>
                      <span>{p.title}</span>
                      {stage !== 'idea' && stage !== 'published' && <span className="segs-mini" aria-label={`${p.checklist.filter(Boolean).length} of ${CHECKLIST.length} steps done`}>{CHECKLIST.map((_, i) => <i key={i} data-on={p.checklist[i] || undefined} />)}</span>}
                    </button>
                  ))}
                </div>
              );
            })}
          </div>
        </section>

        {recent.length > 0 && (
          <section className="card" aria-labelledby="h-recent">
            <h2 id="h-recent" className="lab">Last 30 days</h2>
            <dl className="kpis">
              <div><dd>{recent.length}</dd><dt>published</dt></div>
              {STATS.map(([k, l]) => <div key={k}><dd>{total(k).toLocaleString()}</dd><dt>{l.toLowerCase()}</dt></div>)}
            </dl>
            <span className="sub" style={{ fontSize: 12 }}>Numbers are the ones you type in after a video is out. Nothing connects to YouTube or Twitch.</span>
          </section>
        )}
      </div>

      <Toast notice={notice} onClose={() => setNotice('')} />
    </div>
  );
}
