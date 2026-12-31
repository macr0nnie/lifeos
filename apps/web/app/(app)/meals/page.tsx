'use client';
import { useEffect, useState } from 'react';
import { BookmarkPlus, ExternalLink, Heart, Trash2, Undo2, Utensils, X } from 'lucide-react';
import { recipeFromUrl, splitList, type Recipe } from '@lifeos/shared';
import { api } from '@/lib/client-api';
import { saver } from '@/lib/save';
import { useOpen } from '@/lib/open';
import { removeLater } from '@/lib/undo';
import '../life.css';
import { CardHead } from '@/components/CardHead';
import { Details } from '@/components/Details';
import { PageLoad } from '@/components/PageLoad';
import { Toast } from '@/components/Toast';
import { TabPill } from '@/components/TabPill';
import { Dish, Source } from './Dish';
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
  if (!recipes) return <PageLoad title="Meals" problem={notice} />;

  const run = saver(setNotice);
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

  return (
    <div className="split">
      <div className="split-main sheets life">
        <header className="page-top"><div><h1>Meals</h1><div className="sub">Your grocery list, and recipes: your own and ones you want to try.</div></div></header>
        <div className="sheets">
        <div className="sheet" data-cols="2">
        <Groceries list={groceries} />
        <form className="card" onSubmit={add} aria-label="Add a recipe">
          <CardHead id="h-add" icon={BookmarkPlus} color="mauve" title="Add a recipe">
            <div role="tablist" aria-label="Add a recipe" className="pills seg-group"><TabPill />
              <button type="button" role="tab" className="pill" aria-selected={mode === 'link'} onClick={() => setMode('link')}>Save a link</button>
              <button type="button" role="tab" className="pill" aria-selected={mode === 'own'} onClick={() => setMode('own')}>Write your own</button>
            </div>
          </CardHead>
          <div className="w-row">
            <label style={{ flex: 1 }}><span className="sr-only">{mode === 'link' ? 'Recipe link' : 'Recipe name'}</span><input className="field" style={{ width: '100%' }} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={mode === 'link' ? 'Paste a recipe link' : 'Name your recipe'} /></label>
            {fromLink && <span className="chip pop">{fromLink.name} · {fromLink.source}</span>}
            <button className="btn p" type="submit">{mode === 'link' ? 'Save to try' : 'Save recipe'}</button>
          </div>
          {mode === 'own' && <label className="field-row">Steps<textarea className="field" rows={3} value={steps} onChange={(e) => setSteps(e.target.value)} placeholder="Steps, one per line" /></label>}
          <label className="field-row"><span className="sr-only">Ingredients</span><input className="field" value={ing} onChange={(e) => setIng(e.target.value)} placeholder="Ingredients, optional, comma separated" /></label>
        </form>
        </div>

        {sel && (
          <Details key={sel.id} label="Recipe">
            <div className="w-row"><Source recipe={sel} /><span style={{ flex: 1 }} />
              {sel.status === 'tried' && <button className="btn g sm" onClick={() => void update(sel.id, { status: 'to_try' })}><Undo2 size={13} /> Back to To try</button>}<button className="btn g i" aria-label="Close" onClick={() => setSelected(null)}><X size={16} /></button></div>
            <label className="field-row"><span className="sr-only">Recipe name</span><input className="title-input" defaultValue={sel.name} maxLength={200} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
              onBlur={(e) => { const name = e.target.value.trim(); if (!name) e.target.value = sel.name; else if (name !== sel.name) void update(sel.id, { name }); }} /></label>
            <div className="details-cols">
              <div>
                <Lines label="Ingredients" lines={sel.ingredients} placeholder="One per line" none={sel.url ? 'None written down. They are in the original post.' : 'None yet.'} save={(ingredients) => void update(sel.id, { ingredients })} />
                {sel.ingredients.length > 0 && <button className="btn sm" onClick={() => void groceries.add(sel.ingredients)}>Add to grocery list</button>}
              </div>
              <div>
                <Lines label="Steps" lines={sel.steps} ordered placeholder="One step per line" none={sel.url ? <a href={sel.url} target="_blank" rel="noreferrer noopener">Open the original for the steps</a> : 'No steps yet.'} save={(steps) => void update(sel.id, { steps })} />
              </div>
            </div>
            <label className="field-row">Note<textarea className="field" key={sel.id} defaultValue={sel.note ?? ''} placeholder="e.g. less salt next time" onBlur={(e) => e.target.value !== (sel.note ?? '') && void update(sel.id, { note: e.target.value || null })} /></label>
            <label className="field-row">Link<input type="url" className="field" defaultValue={sel.url ?? ''} maxLength={2000} placeholder="https://" onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
              onBlur={(e) => {
                const url = e.target.value.trim();
                if (url === (sel.url ?? '')) return;
                if (url && !(/^https?:\/\//.test(url) && URL.canParse(url))) return setNotice('Paste a link that starts with https://');
                void update(sel.id, { url: url || null });
              }} /></label>
            <button className="btn g" style={{ alignSelf: 'flex-start' }} onClick={() => { const r = sel; setSelected(null); removeLater(r.name, () => setRecipes((rs) => rs && rs.filter((x) => x.id !== r.id)), () => setRecipes((rs) => rs && [...rs.filter((x) => x.id !== r.id), r]), () => api(`/recipes/${r.id}`, { method: 'DELETE' })); }}><Trash2 size={14} /> Delete</button>
          </Details>
        )}

        <section className="card" aria-label="Recipes">
          <CardHead id="h-recipes" icon={Utensils} color="peach" title="Your cookbook" note={`${recipes.length} ${recipes.length === 1 ? 'recipe' : 'recipes'}`}>
            <div role="tablist" aria-label="Recipe lists" className="pills seg-group"><TabPill />{TABS.map((t) => <button key={t.id} role="tab" className="pill" aria-selected={tab === t.id} onClick={() => setTab(t.id)}>{t.label} <span className="m">{recipes.filter(t.show).length}</span></button>)}</div>
          </CardHead>
          <div className="recipes">
            {list.map((r) => (
              <div key={r.id} className="recipe" aria-current={selected === r.id}>
                <Dish recipe={r} />
                <span className="recipe-meta"><Source recipe={r} /><span className="sub">{r.ingredients.length > 0 && `${r.ingredients.length} ${r.ingredients.length === 1 ? 'ingredient' : 'ingredients'}`}</span></span>
                <button className="plain" style={{ font: '600 15px var(--font-geist-sans), sans-serif' }} onClick={() => setSelected(r.id)}>{r.name}</button>
                {r.status === 'to_try' ? <button className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={() => void update(r.id, { status: 'tried' })}>I made it</button> : (
                  <div className="w-row" style={{ minHeight: 28 }}>
                    <span className="stars" role="group" aria-label={`Rating for ${r.name}`}>{[1, 2, 3, 4, 5].map((n) => <button key={n} aria-label={`${n} star${n > 1 ? 's' : ''}`} aria-pressed={(r.rating ?? 0) >= n} onClick={() => void update(r.id, { rating: n === r.rating ? null : n })}>★</button>)}</span>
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
      </div>

      <Toast notice={notice} onClose={() => setNotice('')} />
    </div>
  );
}

/** A list you read, and edit as text with one line for each. */
function Lines({ label, lines, ordered, none, placeholder, save }: { label: string; lines: string[]; ordered?: boolean; none: React.ReactNode; placeholder: string; save: (lines: string[]) => void }) {
  const [editing, setEditing] = useState(false);
  const List = ordered ? 'ol' : 'ul';
  return (
    <>
      <span className="slot-head"><span className="lab">{label}</span>{!editing && <button className="btn g sm" aria-label={`Edit ${label.toLowerCase()}`} onClick={() => setEditing(true)}>Edit</button>}</span>
      {editing ? (
        <textarea className="field" aria-label={label} autoFocus rows={Math.max(4, lines.length + 1)} defaultValue={lines.join('\n')} placeholder={placeholder}
          onBlur={(e) => { const next = splitList(e.target.value, /\n/); setEditing(false); if (next.join('\n') !== lines.join('\n')) save(next); }} />
      ) : lines.length ? <List style={{ margin: 0, paddingLeft: 18 }}>{lines.map((line, i) => <li key={i}>{line}</li>)}</List> : <span className="sub">{none}</span>}
    </>
  );
}
