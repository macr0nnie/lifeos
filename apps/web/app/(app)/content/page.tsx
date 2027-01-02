'use client';
import { useEffect, useState } from 'react';
import { CalendarRange, ChartNoAxesColumn, Clapperboard, Trash2, X } from 'lucide-react';
import {
  addDays, CHECKLIST, CONTENT_KINDS, CONTENT_STAGES, contentWeeks, parseIdea, weekday, type ContentKind, type ContentPiece, type ContentStage, type ContentStats,
} from '@lifeos/shared';
import { showDate } from '@/lib/dates';
import { api } from '@/lib/client-api';
import { before, saver, shownFirst } from '@/lib/save';
import { altArrow, startDrag } from '@/lib/drag';
import { removeLater } from '@/lib/undo';
import '../life.css';
import { PageWidgets } from '../PageWidgets';
import { CustomizeLink } from '../layouts';
import { useOpen } from '@/lib/open';
import { useToday } from '@/lib/today';
import { CardHead } from '@/components/CardHead';
import { Details } from '@/components/Details';
import { PageLoad } from '@/components/PageLoad';
import { Empty } from '@/components/Empty';
import { LongList } from '@/components/LongList';
import { Toast } from '@/components/Toast';

const STAGE_LABEL: Record<ContentStage, string> = { idea: 'Ideas', making: 'Making', ready: 'Ready', published: 'Published' };
const STAGE_COLOR: Record<ContentStage, string> = { idea: 'overlay1', making: 'blue', ready: 'yellow', published: 'green' };
const KIND_COLOR: Record<ContentKind, string> = { video: 'red', short: 'peach', stream: 'mauve' };
const tint = (kind: ContentKind) => ({ '--c': `var(--${KIND_COLOR[kind]})` }) as React.CSSProperties;
const fmt = (d: string) => showDate(d, { weekday: 'short', day: 'numeric', month: 'short' });
const STATS: [keyof ContentStats, string][] = [['views', 'Views'], ['likes', 'Likes'], ['comments', 'Comments'], ['subscribers', 'Subscribers gained']];

export default function ContentPage() {
  const today = useToday();
  const [pieces, setPieces] = useState<ContentPiece[] | null>(null);
  const [idea, setIdea] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [notice, setNotice] = useState('');

  useEffect(() => { api<{ pieces: ContentPiece[] }>('/content').then((r) => setPieces(r.pieces), (e) => setNotice(e.message)); }, []);
  useOpen(!!today && !!pieces, setSelected);
  if (!today || !pieces) return <PageLoad title="Content" problem={notice} />;

  const run = saver(setNotice);
  const update = (id: string, body: Partial<ContentPiece>) => run(async () => {
    const old = pieces.find((p) => p.id === id)!;
    const show = (change: Partial<ContentPiece>) => setPieces((ps) => ps!.map((p) => (p.id === id ? { ...p, ...change } : p)));
    const row = await shownFirst(() => show(body), () => api<ContentPiece>(`/content/${id}`, { method: 'PATCH', body: body.stage === 'published' ? { ...body, publishedOn: today } : body }), () => show(before(old, body)));
    // Only what the server works out: the rest of a late answer would undo newer edits.
    show({ publishedOn: row.publishedOn });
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
  const move = (p: ContentPiece, stage?: ContentStage) => { if (stage && stage !== p.stage) void update(p.id, { stage }); };
  const thisWeek = addDays(today, -weekday(today));
  const next = pieces.filter((p) => p.stage !== 'published' && p.dueDate && p.dueDate >= today).sort((a, b) => a.dueDate!.localeCompare(b.dueDate!))[0];

  const parts = {
    add: (
        <form className="capture-box" onSubmit={add}>
          <label><span aria-hidden className="blank-check" /><span className="sr-only">New idea</span><input id="new-idea" value={idea} onChange={(e) => setIdea(e.target.value)} placeholder="New idea · add “short” or “stream” to set the type" /><button className="btn p" type="submit">Add</button></label>
          {idea.trim() && <div className="pills"><span className="chip tint pop" style={tint(parseIdea(idea).kind)}>{parseIdea(idea).kind}</span></div>}
        </form>
    ),
    weeks: (
        <section className="banded" aria-labelledby="h-sched">
          <CardHead id="h-sched" icon={CalendarRange} color="peach" title="Next four weeks" />
          <div className="weeks">
            {contentWeeks(pieces, today).map((w) => (
              <div key={w.start} className="week" data-gap={w.gap || undefined} data-now={w.start === thisWeek || undefined}>
                <b>{w.start === thisWeek ? 'This week' : `Week of ${fmt(w.start)}`}</b>
                {w.items.map((p) => <button key={p.id} className="week-item" onClick={() => setSelected(p.id)}><i className="dot" style={{ background: `var(--${KIND_COLOR[p.kind]})` }} /><span><span className="two-lines">{p.title}</span><span className="sub">{showDate(p.dueDate!, { weekday: 'short' })}, {p.kind}</span></span></button>)}
                {w.gap && <span className="gap">{w.items.length ? 'No video yet' : 'No video planned'}</span>}
              </div>
            ))}
          </div>
        </section>
    ),
    pipeline: (
      <div className="part-rows">
        {sel && (
          <Details key={sel.id} label="Selected piece">
            <div className="w-row"><div className="pills" role="group" aria-label="Type">{CONTENT_KINDS.map((k) => <button key={k} className="pill" style={tint(k)} aria-pressed={k === sel.kind} onClick={() => k !== sel.kind && void update(sel.id, { kind: k })}><i className="dot" style={{ background: 'var(--c)' }} />{k}</button>)}</div><span style={{ flex: 1 }} /><button className="btn g i" aria-label="Close" onClick={() => setSelected(null)}><X size={16} /></button></div>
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
                    <label className="field-row">Went out on<input className="field" type="date" max={today} value={sel.publishedOn ?? ''} onChange={(e) => e.target.value && void update(sel.id, { publishedOn: e.target.value })} /></label>
                    <span className="lab">Numbers</span>
                    <span className="sub" style={{ fontSize: 12 }}>Enter them about 7 days after it went out.</span>
                    {STATS.map(([k, l]) => (
                      <label key={k} className="field-row">{l}<input className="field m" inputMode="numeric" defaultValue={sel.stats?.[k] ?? ''} key={`${sel.id}${k}`}
                        onBlur={(e) => {
                          const text = e.target.value.replace(/[,\s]/g, '');
                          if (!/^\d*$/.test(text)) return setNotice(`Couldn't read “${e.target.value}”. Write a whole number.`);
                          const v = text ? Number(text) : undefined;
                          if (v !== sel.stats?.[k]) void update(sel.id, { stats: { ...sel.stats, [k]: v } });
                        }} /></label>
                    ))}
                  </>
                )}
              </div>
            </div>
            <button className="btn g" style={{ alignSelf: 'flex-start' }} onClick={() => { const c = sel; setSelected(null); removeLater(c.title, () => setPieces((ps) => ps && ps.filter((x) => x.id !== c.id)), () => setPieces((ps) => ps && [...ps.filter((x) => x.id !== c.id), c]), () => api(`/content/${c.id}`, { method: 'DELETE' })); }}><Trash2 size={14} /> Delete</button>
          </Details>
        )}
        <section className="banded" aria-labelledby="h-pipe">
          <CardHead id="h-pipe" icon={Clapperboard} color="red" title="Pipeline" note={<span className="mouse-hint">drag a card to its next stage</span>} />
          {!pieces.length ? <div className="band"><Empty start="Add an idea" field="new-idea">Ideas, videos and streams move through here, from first thought to published.</Empty></div> : <div className="cols4 pipeline">
            {CONTENT_STAGES.map((stage) => {
              const cards = pieces.filter((p) => p.stage === stage);
              return (
                <div key={stage} className="col" role="group" aria-label={STAGE_LABEL[stage]} data-stage={stage}>
                  <b className="col-head"><i className="dot" style={{ background: `var(--${STAGE_COLOR[stage]})` }} />{STAGE_LABEL[stage]} <span className="m sub">{cards.length}</span></b>
                  {!cards.length && <span className="col-empty">Nothing here yet</span>}
                  <LongList items={cards}>{(p) => (
                    <button key={p.id} className="kcard" style={tint(p.kind)} aria-current={selected === p.id} aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight" onClick={() => setSelected(p.id)}
                      onPointerDown={(e) => startDrag(e, { zone: '[data-stage]', onDrop: (to) => move(p, to?.dataset.stage as ContentStage | undefined) })}
                      onKeyDown={(e) => { const dir = altArrow(e); if (!dir) return; e.preventDefault(); move(p, CONTENT_STAGES[CONTENT_STAGES.indexOf(stage) + (dir === 'right' ? 1 : dir === 'left' ? -1 : 0)]); }}>
                      <span className="w-line"><span className="chip">{p.kind}</span><span className="sub">{p.publishedOn ? `out ${fmt(p.publishedOn)}` : p.dueDate && fmt(p.dueDate)}</span></span>
                      <span className="two-lines">{p.title}</span>
                      {stage !== 'idea' && stage !== 'published' && <span className="segs-mini" aria-label={`${p.checklist.filter(Boolean).length} of ${CHECKLIST.length} steps done`}>{CHECKLIST.map((_, i) => <i key={i} data-on={p.checklist[i] || undefined} />)}</span>}
                    </button>
                  )}</LongList>
                </div>
              );
            })}
          </div>}
        </section>
      </div>
    ),
    recent: recent.length > 0 && (
          <section className="card" aria-labelledby="h-recent">
            <CardHead id="h-recent" icon={ChartNoAxesColumn} color="green" title="Last 30 days" />
            <dl className="kpis">
              <div><dd>{recent.length}</dd><dt>published</dt></div>
              {STATS.map(([k, l]) => <div key={k}><dd>{total(k).toLocaleString()}</dd><dt>{l.toLowerCase()}</dt></div>)}
            </dl>
            <span className="sub" style={{ fontSize: 12 }}>Numbers are the ones you type in after a video is out. Nothing connects to YouTube or Twitch.</span>
          </section>
        ),
  };

  return (
    <div className="split">
      <div className="split-main sheets life">
        <PageWidgets page="content" title="Content" parts={parts} head={(
          <header className="page-top"><div>
          <h1>Content</h1>
          <div className="sub two-lines">{next ? `Next out: ${next.title}, ${fmt(next.dueDate!)}` : 'Nothing scheduled yet. Give a piece a date to plan it.'}</div>
        </div><CustomizeLink /></header>
        )} />
      </div>

      <Toast notice={notice} onClose={() => setNotice('')} />
    </div>
  );
}
