'use client';
/* eslint-disable @next/next/no-img-element -- private files behind the session cookie, which Next's image optimizer can't fetch */
import { useEffect, useState } from 'react';
import { Check, Clapperboard, ExternalLink, ImagePlus, Play, Trash2, X } from 'lucide-react';
import { TRAININGS, youtubeId, type GymPlan, type Training } from '@lifeos/shared';
import { api, uploadFile } from '@/lib/client-api';
import { removeLater } from '@/lib/undo';
import { CardHead } from '@/components/CardHead';
import { Details } from '@/components/Details';
import { useKept } from '@/lib/kept';

interface Props { run: (r: () => Promise<void>) => Promise<unknown>; didToday: (p: GymPlan) => void }

export function GymPlans({ run, didToday }: Props) {
  const [plans, setPlans] = useState<GymPlan[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [filter, setFilter] = useKept<Training | null>('health.plans', null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { api<{ plans: GymPlan[] }>('/gym-plans').then((r) => setPlans(r.plans), () => setFailed(true)); }, []);

  const change = (f: (p: GymPlan[]) => GymPlan[]) => setPlans((p) => f(p ?? []));
  // A new plan opens straight away, to check its name and pick a focus.
  const add = async (request: () => Promise<GymPlan>) => {
    setBusy(true);
    await run(async () => { const plan = await request(); change((p) => [plan, ...p]); setFilter(null); setOpenId(plan.id); });
    setBusy(false);
  };
  const addVideo = (e: React.FormEvent) => {
    e.preventDefault();
    void add(async () => {
      if (!youtubeId(link)) throw new Error('Paste a link to one YouTube video');
      const plan = await api<GymPlan>('/gym-plans', { method: 'POST', body: { id: crypto.randomUUID(), url: link } });
      setLink('');
      return plan;
    });
  };
  const remove = (plan: GymPlan) => {
    setOpenId(null);
    const at = plans!.indexOf(plan);
    removeLater(plan.title, () => change((p) => p.filter((x) => x.id !== plan.id)), () => change((p) => p.some((x) => x.id === plan.id) ? p : [...p.slice(0, at), plan, ...p.slice(at)]), () => api(`/gym-plans/${plan.id}`, { method: 'DELETE' }));
  };

  const used = TRAININGS.filter((t) => plans?.some((p) => p.focus === t));
  const active = filter && used.includes(filter) ? filter : null;
  const open = plans?.find((p) => p.id === openId);

  return (
    <>
      <section className="card" aria-labelledby="h-plans">
        <CardHead id="h-plans" icon={Clapperboard} color="blue" title="Gym plans" />
        <div className="w-row">
          <form className="gp-add" onSubmit={addVideo}>
            <input className="field" aria-label="YouTube link" value={link} onChange={(e) => setLink(e.target.value)} placeholder="Paste a YouTube link" />
            <button className="btn" type="submit" disabled={busy || !link.trim()}>Save video</button>
          </form>
          <label className="btn gp-upload"><ImagePlus size={15} aria-hidden /> Add picture
            <input type="file" className="sr-only" accept="image/png,image/jpeg,image/gif,image/webp" disabled={busy} onChange={(e) => { const file = e.target.files?.[0]; if (file) void add(() => uploadFile<GymPlan>('/gym-plans/images', file)); e.target.value = ''; }} />
          </label>
        </div>
        {used.length > 0 && (
          <div className="pills" role="group" aria-label="Show plans for">
            <button className="pill" aria-pressed={!active} onClick={() => setFilter(null)}>All</button>
            {used.map((t) => <button key={t} className="pill" aria-pressed={active === t} onClick={() => setFilter(t)}>{t}</button>)}
          </div>
        )}
        {failed && <span className="err">Your plans could not be loaded. Reload the page to try again.</span>}
        {plans?.length === 0 && <span className="sub">Save workout pictures and videos here, then open one and follow along.</span>}
        {!!plans?.length && (
          <div className="gp-grid">
            {plans.filter((p) => !active || p.focus === active).map((p) => (
              <button key={p.id} className="gp-card" aria-label={`Open ${p.title}`} onClick={() => setOpenId(p.id)}>
                <span className="gp-thumb">
                  <img src={p.fileId ? `/api/v1/files/${p.fileId}` : `https://i.ytimg.com/vi/${p.youtubeId}/mqdefault.jpg`} alt="" loading="lazy" onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }} />
                  {p.youtubeId && <i><Play size={16} fill="currentColor" /></i>}
                </span>
                <b>{p.title}</b><small>{p.focus ?? 'No focus yet'}</small>
              </button>
            ))}
          </div>
        )}
      </section>
      {open && <Viewer key={open.id} plan={open} close={() => setOpenId(null)} remove={() => remove(open)} didToday={() => { setOpenId(null); didToday(open); }} saved={(next) => change((p) => p.map((x) => (x.id === next.id ? next : x)))} />}
    </>
  );
}

function Viewer({ plan, close, remove, didToday, saved }: { plan: GymPlan; close: () => void; remove: () => void; didToday: () => void; saved: (p: GymPlan) => void }) {
  const [error, setError] = useState('');
  const save = (body: Partial<Pick<GymPlan, 'title' | 'focus'>>) => {
    setError('');
    api<GymPlan>(`/gym-plans/${plan.id}`, { method: 'PATCH', body }).then(saved, (e) => setError(e.message));
  };

  return (
    <Details label="Gym plan">
      <div className="w-row">
        <input className="title-input" aria-label="Plan name" defaultValue={plan.title} maxLength={120} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          onBlur={(e) => { const title = e.target.value.trim(); if (!title) e.target.value = plan.title; else if (title !== plan.title) save({ title }); }} />
        <button className="btn g i" aria-label="Close" onClick={close}><X size={18} /></button>
      </div>
      {plan.youtubeId
        // The pages send no referrer, but YouTube refuses to play embeds without one.
        ? <iframe className="gp-media" src={`https://www.youtube-nocookie.com/embed/${plan.youtubeId}?rel=0&playsinline=1`} title={plan.title} referrerPolicy="strict-origin-when-cross-origin" allow="fullscreen; encrypted-media; picture-in-picture" allowFullScreen />
        // Its height is only known once loaded, so bring the grown card into view again.
        : <img className="gp-media" src={`/api/v1/files/${plan.fileId}`} alt={plan.title} onLoad={(e) => e.currentTarget.closest('.details')!.scrollIntoView({ block: 'nearest' })} />}
      <div className="pills" role="group" aria-label="Focus">
        {TRAININGS.map((t) => <button key={t} className="pill" aria-pressed={plan.focus === t} onClick={() => save({ focus: plan.focus === t ? null : t })}>{t}</button>)}
      </div>
      {error && <span className="err" role="alert">{error}</span>}
      <div className="w-row">
        <button className="btn p" onClick={didToday}><Check size={15} /> Did this today</button>
        <a className="btn" target="_blank" rel="noreferrer" href={plan.fileId ? `/api/v1/files/${plan.fileId}` : `https://www.youtube.com/watch?v=${plan.youtubeId}`}><ExternalLink size={14} /> {plan.fileId ? 'Full size' : 'Open on YouTube'}</a>
        <span style={{ flex: 1 }} />
        <button className="btn g" onClick={remove}><Trash2 size={14} /> Remove</button>
      </div>
    </Details>
  );
}
