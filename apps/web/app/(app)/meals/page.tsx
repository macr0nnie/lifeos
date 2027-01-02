'use client';
import { useEffect, useState } from 'react';
import { BookmarkPlus, ExternalLink, Heart, LayoutGrid, List, Search, Trash2, Undo2, Utensils, X } from 'lucide-react';
import { recipeFromUrl, splitList, type Recipe } from '@lifeos/shared';
import { api } from '@/lib/client-api';
import { saver } from '@/lib/save';
import { PageWidgets } from '../PageWidgets';
import { CustomizeLink } from '../layouts';
import { useOpen } from '@/lib/open';
import { removeLater } from '@/lib/undo';
import '../life.css';
import { CardHead } from '@/components/CardHead';
import { Details } from '@/components/Details';
import { PageLoad } from '@/components/PageLoad';
import { Empty } from '@/components/Empty';
import { LongList } from '@/components/LongList';
import { Toast } from '@/components/Toast';
import { TabPill } from '@/components/TabPill';
import { Dish, Source } from './Dish';
import { Groceries, useGroceries } from './Groceries';
import { useKept } from '@/lib/kept';
import { cookbook, TABS, type Sort, type Tab } from './cookbook';
import { Cooking } from './Cooking';

export default function MealsPage() {
  const [recipes, setRecipes] = useState<Recipe[] | null>(null);
  const [mode, setMode] = useKept<'link' | 'own'>('meals.add', 'link');
  const [draft, setDraft] = useState('');
  const [steps, setSteps] = useState('');
  const [ing, setIng] = useState('');
  const [tab, setTab] = useKept<Tab>('meals.tab', 'to_try');
  const [find, setFind] = useKept('meals.find', '');
  const [sort, setSort] = useKept<Sort>('meals.sort', 'recent');
  const [layout, setLayout] = useKept<'tiles' | 'list'>('meals.layout', 'tiles');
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
  const list = cookbook(recipes, tab, find, sort);

  const parts = {
    groceries: <Groceries list={groceries} />,
    add: (
        <form className="card" onSubmit={add} aria-label="Add a recipe">
          <CardHead id="h-add" icon={BookmarkPlus} color="mauve" title="Add a recipe">
            <div role="tablist" aria-label="Add a recipe" className="pills seg-group"><TabPill />
              <button type="button" role="tab" className="pill" aria-selected={mode === 'link'} onClick={() => setMode('link')}>Save a link</button>
              <button type="button" role="tab" className="pill" aria-selected={mode === 'own'} onClick={() => setMode('own')}>Write your own</button>
            </div>
          </CardHead>
          <div className="w-row">
            <label style={{ flex: 1 }}><span className="sr-only">{mode === 'link' ? 'Recipe link' : 'Recipe name'}</span><input id="new-recipe" className="field" style={{ width: '100%' }} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={mode === 'link' ? 'Paste a recipe link' : 'Name your recipe'} /></label>
            {fromLink && <span className="chip pop">{fromLink.name} · {fromLink.source}</span>}
            <button className="btn p" type="submit">{mode === 'link' ? 'Save to try' : 'Save recipe'}</button>
          </div>
          {mode === 'own' && <label className="field-row">Steps<textarea className="field" rows={3} value={steps} onChange={(e) => setSteps(e.target.value)} placeholder="Steps, one per line" /></label>}
          <label className="field-row"><span className="sr-only">Ingredients</span><input className="field" value={ing} onChange={(e) => setIng(e.target.value)} placeholder="Ingredients, optional, comma separated" /></label>
        </form>
    ),
    cookbook: (
      <div className="part-rows">
        {sel && (
          <Details key={sel.id} label="Recipe">
            <div className="w-row"><Source recipe={sel} /><span style={{ flex: 1 }} />
              {sel.status === 'tried' && <button className="btn g sm" onClick={() => void update(sel.id, { status: 'to_try' })}><Undo2 size={13} /> Back to To try</button>}<button className="btn g i" aria-label="Close" onClick={() => setSelected(null)}><X size={16} /></button></div>
            <label className="field-row"><span className="sr-only">Recipe name</span><input className="title-input" defaultValue={sel.name} maxLength={200} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
              onBlur={(e) => { const name = e.target.value.trim(); if (!name) e.target.value = sel.name; else if (name !== sel.name) void update(sel.id, { name }); }} /></label>
            <Cooking recipe={sel} update={(body) => void update(sel.id, body)} buy={(items) => void groceries.add(items)} />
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
          {recipes.length > 0 && <div className="recipe-tools">
            <label className="recipe-find"><Search size={16} aria-hidden /><span className="sr-only">Find a recipe</span><input type="search" className="field" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find by name or ingredient" /></label>
            <select className="field" aria-label="Sort recipes" value={sort} onChange={(e) => setSort(e.target.value as Sort)}><option value="recent">Newest first</option><option value="name">By name</option><option value="rating">Most stars first</option></select>
            <span role="group" aria-label="Show recipes as">
              <button className="btn g i" aria-label="Pictures" aria-pressed={layout === 'tiles'} onClick={() => setLayout('tiles')}><LayoutGrid size={16} /></button>
              <button className="btn g i" aria-label="List" aria-pressed={layout === 'list'} onClick={() => setLayout('list')}><List size={16} /></button>
            </span>
          </div>}
          <div className="recipes" data-layout={layout}>
            <LongList key={tab} items={list}>{(r) => (
              <div key={r.id} data-id={r.id} className="recipe" aria-current={selected === r.id}>
                <Dish recipe={r} />
                <span className="recipe-meta"><Source recipe={r} /><span className="sub">{r.ingredients.length > 0 && `${r.ingredients.length} ${r.ingredients.length === 1 ? 'ingredient' : 'ingredients'}`}</span></span>
                <button className="plain" style={{ font: '600 15px var(--font-geist-sans), sans-serif' }} onClick={() => setSelected(r.id)}><span className="two-lines">{r.name}</span></button>
                {r.status === 'to_try' ? <button className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={() => void update(r.id, { status: 'tried' })}>I made it</button> : (
                  <div className="w-row" style={{ minHeight: 28 }}>
                    <span className="stars" role="group" aria-label={`Rating for ${r.name}`}>{[1, 2, 3, 4, 5].map((n) => <button key={n} aria-label={`${n} star${n > 1 ? 's' : ''}`} aria-pressed={(r.rating ?? 0) >= n} onClick={() => void update(r.id, { rating: n === r.rating ? null : n })}>★</button>)}</span>
                    <button className="btn g i" aria-pressed={r.favourite} aria-label={`${r.favourite ? 'Remove from' : 'Add to'} favourites: ${r.name}`} onClick={() => void update(r.id, { favourite: !r.favourite })}><Heart size={15} fill={r.favourite ? 'var(--red)' : 'none'} color={r.favourite ? 'var(--red)' : undefined} /></button>
                  </div>
                )}
                {r.url && <a href={r.url} target="_blank" rel="noreferrer noopener" className="sub" style={{ fontSize: 12 }}>Open the recipe <ExternalLink size={11} /></a>}
              </div>
            )}</LongList>
          </div>
          {!recipes.length ? <Empty start="Add a recipe" field="new-recipe">Recipes you save or write land here, ready to try and rate.</Empty> : !list.length && (find.trim() ? <span className="sub">No recipe here matches “{find.trim()}”. <button className="btn sm" onClick={() => { setFind(''); setTab('all'); }}>Show all recipes</button></span> : <span className="sub">{tab === 'to_try' ? 'Paste a recipe link above to save it for later.' : tab === 'favourites' ? 'Heart a recipe you have made to keep it here.' : 'Nothing here yet.'}</span>)}
        </section>
      </div>
    ),
  };

  return (
    <div className="split">
      <div className="split-main sheets life">
        <PageWidgets page="meals" title="Meals" parts={parts} head={(
        <header className="page-top"><div><h1>Meals</h1><div className="sub">Your grocery list, and recipes: your own and ones you want to try.</div></div><CustomizeLink /></header>
        )} />
      </div>

      <Toast notice={notice} onClose={() => setNotice('')} />
    </div>
  );
}
