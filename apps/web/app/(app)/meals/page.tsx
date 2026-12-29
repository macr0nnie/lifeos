'use client';
import { useEffect, useState } from 'react';
import { BookOpen, ExternalLink, Heart, Search, UtensilsCrossed } from 'lucide-react';
import { recipeFromUrl, splitList, type Recipe } from '@lifeos/shared';
import { api } from '@/lib/client-api';
import { useOpen } from '@/lib/open';
import { removeLater } from '@/lib/undo';
import '../life.css';
import { RecipeDetails } from './RecipeDetails';
import { TABS, recipeCollection, recipeHost, recipeFromText, recipeLines, type RecipeSort, type RecipeTab } from './recipe-collection';
import './meals.css';
import { Toast } from '@/components/Toast';
import { TabPill } from '@/components/TabPill';
import { Groceries, useGroceries } from './Groceries';
import { useKept } from '@/lib/kept';

export default function MealsPage() {
  const [recipes, setRecipes] = useState<Recipe[] | null>(null);
  const [mode, setMode] = useKept<'link' | 'own'>('meals.add', 'link');
  const [draft, setDraft] = useState('');
  const [showAdd,setShowAdd]=useKept('meals.show-add',true);
  const [steps, setSteps] = useState('');
  const [ing, setIng] = useState('');
  const [pasting,setPasting]=useState(false),[pasted,setPasted]=useState(''),[importedLines,setImportedLines]=useState(false);
  const [tab, setTab] = useKept<RecipeTab>('meals.tab', 'all');
  const [query, setQuery] = useKept<string>('meals.search', '');
  const [sort, setSort] = useKept<RecipeSort>('meals.sort', 'recent');
  const [layout, setLayout] = useKept<'tiles' | 'list'>('meals.view','tiles');
  const [selected, setSelected] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const groceries = useGroceries(setNotice);

  useEffect(() => { api<{ recipes: Recipe[] }>('/recipes').then((r) => setRecipes(r.recipes), (e) => setNotice(e.message)); }, []);
  useOpen(!!recipes, setSelected);
  if (!recipes) return null;

  async function run(request: () => Promise<void>) {
    try { await request(); return true; } catch (e) { setNotice(e instanceof Error ? e.message : 'That did not save'); return false; }
  }
  const update = (id: string, body: Partial<Recipe>) => run(async () => {
    const row = await api<Recipe>(`/recipes/${id}`, { method: 'PATCH', body });
    setRecipes((rs) => rs!.map((r) => (r.id === id ? row : r)));
  });
  const fromLink = (() => {try {return mode==='link'&&/^https?:\/\//.test(draft.trim())?recipeFromUrl(draft.trim()):null;} catch {return null;}})();
  const add = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    if (mode === 'link' && !fromLink) return setNotice('Paste a link that starts with https://');
    void run(async () => {
      const body = mode === 'link'
        ? { id: crypto.randomUUID(), name: fromLink!.name, url: draft.trim(), ingredients: importedLines||ing.includes('\n')?recipeLines(ing):splitList(ing) }
        : { id: crypto.randomUUID(), name: draft.trim(), mine: true, steps: splitList(steps, /\n/), ingredients: importedLines||ing.includes('\n')?recipeLines(ing):splitList(ing) };
      const row = await api<Recipe>('/recipes', { method: 'POST', body });
      setRecipes((rs) => [...rs!, row]);
      setTab(row.mine ? 'mine' : 'to_try'); setQuery('');
      setDraft(''); setSteps(''); setIng(''); setPasted(''); setPasting(false); setImportedLines(false);
    });
  };
  const sel = recipes.find((r) => r.id === selected);
  const list = recipeCollection(recipes,tab,query,sort);

  return (
    <div className="split">
      <div className="split-main life meal-page">
        <header className="meal-hero"><div><span className="lab">Personal recipe book</span><h1>Meals</h1><p className="sub">Save what sounds good, cook your favourites, and make shopping easier.</p></div><div className="meal-hero-icon" aria-hidden><UtensilsCrossed size={33}/></div></header>
        <nav className="meal-jump" aria-label="Meals shortcuts"><a className="btn sm" href="#recipe-library">Recipes</a><a className="btn sm" href="#meal-add">Add recipe</a><a className="btn sm" href="#meal-shopping">Grocery list</a></nav>
        <div className="meal-layout"><div id="meal-shopping" className="meal-shopping"><Groceries list={groceries} /></div><div className="meal-library">
        <section id="meal-add" className="card recipe-add">
          <div className="w-row"><h2 style={{flex:1,margin:0}}>Add a recipe</h2><button className="btn sm" aria-expanded={showAdd} onClick={()=>setShowAdd(!showAdd)}>{showAdd?'Hide add form':'Show add form'}</button></div>
          {showAdd&&<form className="recipe-add-form" onSubmit={add} aria-label="Add a recipe">
          <div role="tablist" aria-label="Add a recipe" className="pills"><TabPill />
            <button type="button" role="tab" className="pill" aria-selected={mode === 'link'} onClick={() => setMode('link')}>Save a link</button>
            <button type="button" role="tab" className="pill" aria-selected={mode === 'own'} onClick={() => setMode('own')}>Write your own</button>
          </div>
          <div className="w-row">
            <label style={{ flex: 1 }}><span className="sr-only">{mode === 'link' ? 'Recipe link' : 'Recipe name'}</span><input className="field" style={{ width: '100%' }} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={mode === 'link' ? 'Paste a recipe link' : 'Name your recipe'} /></label>
            {fromLink && <span className="chip pop">{fromLink.name} · {fromLink.source}</span>}
            <button className="btn p" type="submit">{mode === 'link' ? 'Save to try' : 'Save recipe'}</button>
          </div>
          {mode==='own'&&<div className="recipe-paste">
            <button className="btn sm" type="button" onClick={()=>setPasting(!pasting)} aria-expanded={pasting}>{pasting?'Hide pasted text':'Paste recipe text'}</button>
            {pasting&&<><label className="field-row">Pasted recipe<textarea className="field" rows={5} value={pasted} onChange={e=>setPasted(e.target.value)} placeholder={'Recipe title\nIngredients\n- ...\nInstructions\n1. ...'}/></label><div className="w-row"><button className="btn sm" type="button" onClick={()=>{const r=recipeFromText(pasted);if(!r){setNotice('Use a title, Ingredients heading and Instructions or Method heading. Nothing was saved.');return;}if((draft||steps||ing)&&!window.confirm('Replace the current unsaved recipe draft?'))return;setDraft(r.name);setIng(r.ingredients.join('\n'));setSteps(r.steps.join('\n'));setImportedLines(true);setPasting(false);}}>Fill recipe draft</button><span className="sub">Review before saving; no website fetch.</span></div></>}
          </div>}
          {mode === 'own' && <label className="field-row">Steps<textarea className="field" rows={3} value={steps} onChange={(e) => setSteps(e.target.value)} placeholder="Steps, one per line" /></label>}
          <label className="field-row"><span className="sr-only">Ingredients</span><textarea className="field" rows={mode==='own'?3:2} value={ing} onChange={(e) => setIng(e.target.value)} placeholder="Ingredients, one per line (or comma separated)" /></label>
        </form>}</section>

        {sel && <RecipeDetails key={sel.id} recipe={sel} update={body=>update(sel.id,body)} close={()=>setSelected(null)} addGroceries={groceries.add} remove={()=>{const r=sel;setSelected(null);removeLater(r.name,()=>setRecipes(rs=>rs&&rs.filter(x=>x.id!==r.id)),()=>setRecipes(rs=>rs&&[...rs.filter(x=>x.id!==r.id),r]),()=>api(`/recipes/${r.id}`,{method:'DELETE'}));}}/>}

        <section id="recipe-library" className="card recipe-library" aria-label="Recipes">
          <div className="meal-library-head"><div><h2><BookOpen size={19}/> Recipe collection</h2><span className="sub">{recipes.length} saved · {recipes.filter(r=>r.status==='to_try').length} to try</span></div></div>
          <div role="tablist" aria-label="Recipe lists" className="pills meal-tabs"><TabPill />{TABS.map((t) => <button key={t.id} role="tab" className="pill" aria-selected={tab === t.id} onClick={() => setTab(t.id)}>{t.label} <span className="m">{recipes.filter(t.show).length}</span></button>)}</div>
          <div className="recipe-toolbar">
            <label className="recipe-search"><Search size={16}/><input className="field" aria-label="Search recipes" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search title, ingredient, or note"/></label>
            <label className="recipe-sort"><span className="sr-only">Sort recipes</span><select className="field" value={sort} onChange={e=>setSort(e.target.value as RecipeSort)}><option value="recent">Recently saved</option><option value="name">Name A–Z</option><option value="rating">Top rated</option></select></label>
            <div className="pills" role="group" aria-label="Recipe view"><button className="pill" aria-pressed={layout==='tiles'} onClick={()=>setLayout('tiles')}>Tiles</button><button className="pill" aria-pressed={layout==='list'} onClick={()=>setLayout('list')}>List</button></div>
          </div>
          {query.trim()&&<span className="sub">{list.length} matching recipe{list.length===1?'':'s'} <button className="plain" onClick={()=>setQuery('')}>Clear search</button></span>}
          <div className="recipes meal-recipes" data-view={layout}>
            {list.map((r) => (
              <div key={r.id} className="recipe meal-recipe" aria-current={selected === r.id}>
                <div className="recipe-badge"><span className="recipe-emblem" data-tried={r.status==='tried'} aria-hidden><UtensilsCrossed size={18}/></span><span className="lab">{r.mine?'My own':recipeHost(r.url)}</span><span className="recipe-state" data-tried={r.status==='tried'}>{r.status==='tried'?'Tried':'To try'}</span></div>
                <button className="plain recipe-title" onClick={() => setSelected(r.id)}>{r.name}</button>
                <span className="sub">{r.ingredients.length} ingredient{r.ingredients.length===1?'':'s'} · {r.steps.length} step{r.steps.length===1?'':'s'}</span>
                {r.ingredients.length>0&&<p className="recipe-ingredients" title={r.ingredients.join(', ')}>{r.ingredients.slice(0,3).join(' · ')}{r.ingredients.length>3?' …':''}</p>}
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
          {!list.length && <span className="sub">{query.trim()?'No matches. Try another ingredient or clear search.':tab === 'to_try' ? 'Paste a recipe link above to save it for later.' : tab === 'favourites' ? 'Heart a recipe you have made to keep it here.' : 'Nothing here yet.'}</span>}
        </section></div></div>
      </div>

      <Toast notice={notice} onClose={() => setNotice('')} />
    </div>
  );
}
