'use client';
import { useEffect, useState } from 'react';
import { ExternalLink, Heart, Trash2, X } from 'lucide-react';
import { recipeFromUrl, splitList, type Recipe } from '@lifeos/shared';
import { api } from '@/lib/client-api';
import { useOpen } from '@/lib/open';
import { removeLater } from '@/lib/undo';
import '../life.css';
import { Details } from '@/components/Details';
import { Toast } from '@/components/Toast';
import { TabPill } from '@/components/TabPill';
import { Groceries, useGroceries } from './Groceries';
import { useKept } from '@/lib/kept';

type Tab = 'to_try' | 'tried' | 'favourites' | 'mine';
const TABS: { id: Tab; label: string; show: (r: Recipe) => boolean }[] = [
  { id: 'to_try', label: 'To try', show: (r) => r.status === 'to_try' },
  { id: 'tried', label: 'Tried', show: (r) => r.status === 'tried' },
  { id: 'favourites', label: 'Favourites', show: (r) => r.favourite },
  { id: 'mine', label: 'My own', show: (r) => r.mine },
];

export default function MealsPage() {
  const [recipes, setRecipes] = useState<Recipe[] | null>(null);
  const [mode, setMode] = useKept<'link' | 'own'>('meals.add', 'link');
  const [draft, setDraft] = useState('');
  const [steps, setSteps] = useState('');
  const [ing, setIng] = useState('');
  const [tab, setTab] = useKept<Tab>('meals.tab', 'to_try');
  const [selected, setSelected] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const groceries = useGroceries(setNotice);

  useEffect(() => { api<{ recipes: Recipe[] }>('/recipes').then((r) => setRecipes(r.recipes), (e) => setNotice(e.message)); }, []);
  useOpen(!!recipes, setSelected);
  if (!recipes) return null;

  async function run(request: () => Promise<void>) {
    try { await request(); } catch (e) { setNotice(e instanceof Error ? e.message : 'That did not save'); }
  }
  const update = (id: string, body: Partial<Recipe>) => run(async () => {
    const row = await api<Recipe>(`/recipes/${id}`, { method: 'PATCH', body });
    setRecipes((rs) => rs!.map((r) => (r.id === id ? row : r)));
  });
  const fromLink = mode === 'link' && /^https?:\/\//.test(draft.trim()) ? recipeFromUrl(draft.trim()) : null;
  const add = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    if (mode === 'link' && !fromLink) return setNotice('Paste a link that starts with https://');
    void run(async () => {
      const body = mode === 'link'
        ? { id: crypto.randomUUID(), name: fromLink!.name, url: draft.trim(), ingredients: splitList(ing) }
        : { id: crypto.randomUUID(), name: draft.trim(), mine: true, steps: splitList(steps, /\n/), ingredients: splitList(ing) };
      const row = await api<Recipe>('/recipes', { method: 'POST', body });
      setRecipes((rs) => [...rs!, row]);
      setTab(row.mine ? 'mine' : 'to_try');
      setDraft(''); setSteps(''); setIng('');
    });
  };
  const sel = recipes.find((r) => r.id === selected);
  const list = recipes.filter(TABS.find((t) => t.id === tab)!.show);
  const host = (u: string | null) => (u ? new URL(u).hostname.replace(/^www\./, '') : 'your recipe');

  return (
    <div className="split">
      <div className="split-main life">
        <div><h1>Meals</h1><div className="sub" style={{ marginTop: 6 }}>Your grocery list, and recipes: your own and ones you want to try.</div></div>
        <Groceries list={groceries} />
        <form className="card" onSubmit={add} aria-label="Add a recipe">
          <div role="tablist" aria-label="Add a recipe" className="pills"><TabPill />
            <button type="button" role="tab" className="pill" aria-selected={mode === 'link'} onClick={() => setMode('link')}>Save a link</button>
            <button type="button" role="tab" className="pill" aria-selected={mode === 'own'} onClick={() => setMode('own')}>Write your own</button>
          </div>
          <div className="w-row">
            <label style={{ flex: 1 }}><span className="sr-only">{mode === 'link' ? 'Recipe link' : 'Recipe name'}</span><input className="field" style={{ width: '100%' }} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={mode === 'link' ? 'Paste a recipe link' : 'Name your recipe'} /></label>
            {fromLink && <span className="chip pop">{fromLink.name} · {fromLink.source}</span>}
            <button className="btn p" type="submit">{mode === 'link' ? 'Save to try' : 'Save recipe'}</button>
          </div>
          {mode === 'own' && <label className="field-row">Steps<textarea className="field" rows={3} value={steps} onChange={(e) => setSteps(e.target.value)} placeholder="Steps, one per line" /></label>}
          <label className="field-row"><span className="sr-only">Ingredients</span><input className="field" value={ing} onChange={(e) => setIng(e.target.value)} placeholder="Ingredients, optional, comma separated" /></label>
        </form>

        {sel && (
          <Details key={sel.id} label="Recipe">
            <div className="w-row"><span className="sub" style={{ flex: 1 }}>{sel.mine ? 'your recipe' : host(sel.url)}</span><button className="btn g i" aria-label="Close" onClick={() => setSelected(null)}><X size={16} /></button></div>
            <b style={{ fontSize: 18 }}>{sel.name}</b>
            <div className="details-cols">
              <div>
                <span className="lab">Ingredients</span>
                {sel.ingredients.length ? <ul style={{ margin: 0, paddingLeft: 18 }}>{sel.ingredients.map((i) => <li key={i}>{i}</li>)}</ul> : <span className="sub">None written down. They are in the original post.</span>}
                {sel.ingredients.length > 0 && <button className="btn sm" onClick={() => void groceries.add(sel.ingredients)}>Add to grocery list</button>}
              </div>
              <div>
                <span className="lab">Steps</span>
                {sel.steps.length ? <ol style={{ margin: 0, paddingLeft: 18 }}>{sel.steps.map((s, i) => <li key={i}>{s}</li>)}</ol> : sel.url ? <a href={sel.url} target="_blank" rel="noreferrer noopener">Open the original for the steps</a> : <span className="sub">No steps yet.</span>}
              </div>
            </div>
            <label className="field-row">Note<textarea className="field" key={sel.id} defaultValue={sel.note ?? ''} placeholder="e.g. less salt next time" onBlur={(e) => e.target.value !== (sel.note ?? '') && void update(sel.id, { note: e.target.value || null })} /></label>
            <button className="btn g" style={{ alignSelf: 'flex-start' }} onClick={() => { const r = sel; setSelected(null); removeLater(r.name, () => setRecipes((rs) => rs && rs.filter((x) => x.id !== r.id)), () => setRecipes((rs) => rs && [...rs.filter((x) => x.id !== r.id), r]), () => api(`/recipes/${r.id}`, { method: 'DELETE' })); }}><Trash2 size={14} /> Delete</button>
          </Details>
        )}

        <section className="card" aria-label="Recipes">
          <div role="tablist" aria-label="Recipe lists" className="pills"><TabPill />{TABS.map((t) => <button key={t.id} role="tab" className="pill" aria-selected={tab === t.id} onClick={() => setTab(t.id)}>{t.label} <span className="m">{recipes.filter(t.show).length}</span></button>)}</div>
          <div className="recipes">
            {list.map((r) => (
              <div key={r.id} className="recipe" aria-current={selected === r.id}>
                <span className="sub" style={{ fontSize: 11.5 }}>{r.mine ? 'your recipe' : host(r.url)}{r.ingredients.length ? ` · ${r.ingredients.length} ingredients` : ''}</span>
                <button className="plain" style={{ fontWeight: 600, fontSize: 15 }} onClick={() => setSelected(r.id)}>{r.name}</button>
                {r.status === 'to_try' ? <button className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={() => void update(r.id, { status: 'tried' })}>I made it</button> : (
                  <div className="w-row" style={{ minHeight: 28 }}>
                    <span className="stars" role="group" aria-label={`Rating for ${r.name}`}>{[1, 2, 3, 4, 5].map((n) => <button key={n} aria-label={`${n} star${n > 1 ? 's' : ''}`} aria-pressed={(r.rating ?? 0) >= n} onClick={() => void update(r.id, { rating: n })}>★</button>)}</span>
                    <button className="btn g i" aria-pressed={r.favourite} aria-label={`${r.favourite ? 'Remove from' : 'Add to'} favourites: ${r.name}`} onClick={() => void update(r.id, { favourite: !r.favourite })}><Heart size={15} fill={r.favourite ? 'var(--red)' : 'none'} color={r.favourite ? 'var(--red)' : undefined} /></button>
                  </div>
                )}
                {r.url && <a href={r.url} target="_blank" rel="noreferrer noopener" className="sub" style={{ fontSize: 12 }}>Open the recipe <ExternalLink size={11} /></a>}
              </div>
            ))}
          </div>
          {!list.length && <span className="sub">{tab === 'to_try' ? 'Paste a recipe link above to save it for later.' : tab === 'favourites' ? 'Heart a recipe you have made to keep it here.' : 'Nothing here yet.'}</span>}
        </section>
      </div>

      <Toast notice={notice} onClose={() => setNotice('')} />
    </div>
  );
}
