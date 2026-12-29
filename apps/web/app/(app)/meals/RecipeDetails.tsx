'use client';
import { useState } from 'react';
import { Check, CheckSquare, ExternalLink, Pencil, ShoppingBasket, Trash2, X } from 'lucide-react';
import { RecipePatch, type Recipe } from '@lifeos/shared';
import { Details } from '@/components/Details';
import { recipeHost, recipeLines } from './recipe-collection';

export function RecipeDetails({ recipe:r, update, close, remove, addGroceries }: {
  recipe:Recipe;update:(body:Partial<Recipe>)=>Promise<boolean>;close:()=>void;remove:()=>void;addGroceries:(items:string[])=>Promise<boolean>;
}) {
  const [editing,setEditing]=useState(false),[saving,setSaving]=useState(false),[notice,setNotice]=useState('');
  const [name,setName]=useState(r.name),[ingredients,setIngredients]=useState(r.ingredients.join('\n')),[steps,setSteps]=useState(r.steps.join('\n'));
  const [chosen,setChosen]=useState(()=>new Set(r.ingredients.map((_,i)=>i)));
  const [cooked,setCooked]=useState(()=>new Set<number>());
  function edit() { setName(r.name);setIngredients(r.ingredients.join('\n'));setSteps(r.steps.join('\n'));setNotice('');setEditing(true); }
  async function save(e:React.FormEvent) {
    e.preventDefault(); if (saving) return;
    const parsed=RecipePatch.safeParse({name,ingredients:recipeLines(ingredients),steps:recipeLines(steps)});
    if(!parsed.success){setNotice(parsed.error.issues[0]?.message??'Check the recipe details');return;}
    setSaving(true);setNotice('');
    try {
      if(await update(parsed.data as Partial<Recipe>)){
        setChosen(new Set(parsed.data.ingredients?.map((_,i)=>i)??[]));setCooked(new Set());setEditing(false);
      }
    } finally {setSaving(false);}
  }
  const toggle=(set:Set<number>,i:number)=>{const next=new Set(set);if(next.has(i))next.delete(i);else next.add(i);return next;};
  return <Details label="Recipe">
    <div className="meal-detail-top">
      <div><span className="lab">{r.mine?'Your own recipe':recipeHost(r.url)} · {r.status==='tried'?'Tried':'To try'}</span><h2>{r.name}</h2></div>
      <button className="btn sm" onClick={editing?()=>setEditing(false):edit} disabled={saving}>{editing?'Cancel edit':<><Pencil size={14}/> Edit recipe</>}</button>
      <button className="btn g i" aria-label="Close" onClick={close}><X size={16}/></button>
    </div>
    {editing?<form className="recipe-editor" onSubmit={save}>
      <label className="field-row">Recipe title<input className="field" required maxLength={200} value={name} onChange={e=>setName(e.target.value)} /></label>
      <div className="details-cols">
        <label className="field-row">Recipe ingredients<textarea className="field" rows={7} value={ingredients} onChange={e=>setIngredients(e.target.value)} placeholder="One ingredient per line"/></label>
        <label className="field-row">Recipe steps<textarea className="field" rows={7} value={steps} onChange={e=>setSteps(e.target.value)} placeholder="One step per line"/></label>
      </div>
      <span className="sub">One item per line; original link, rating, note and status stay intact.</span>
      {notice&&<span role="alert" className="err">{notice}</span>}
      <div className="w-row"><button className="btn p" type="submit" disabled={saving}>{saving?'Saving…':'Save changes'}</button><button type="button" className="btn" onClick={()=>setEditing(false)} disabled={saving}>Cancel</button></div>
    </form>:<div className="details-cols recipe-details-cols">
      <div className="recipe-checklist">
        <div className="recipe-list-head"><span className="lab">Ingredients <span className="m">{r.ingredients.length}</span></span>{r.ingredients.length>0&&<button className="btn g sm" onClick={()=>setChosen(chosen.size===r.ingredients.length?new Set():new Set(r.ingredients.map((_,i)=>i)))}>{chosen.size===r.ingredients.length?'Clear selection':'Select all'}</button>}</div>
        {r.ingredients.length? <ul>{r.ingredients.map((item,i)=><li key={i}><label><input type="checkbox" checked={chosen.has(i)} onChange={()=>setChosen(toggle(chosen,i))}/><span>{item}</span></label></li>)}</ul>:<span className="sub">No ingredients saved. Add them when you edit this recipe.</span>}
        {r.ingredients.length>0&&<button className="btn sm" disabled={!chosen.size} onClick={()=>void addGroceries(r.ingredients.filter((_,i)=>chosen.has(i)))}><ShoppingBasket size={14}/>{chosen.size===r.ingredients.length?'Add to grocery list':'Add selected to grocery list'}</button>}
      </div>
      <div className="recipe-checklist">
        <div className="recipe-list-head"><span className="lab">Method {r.steps.length>0&&<span className="m">{cooked.size}/{r.steps.length}</span>}</span>{cooked.size>0&&<button className="btn g sm" onClick={()=>setCooked(new Set())}>Reset steps</button>}</div>
        {r.steps.length?<ol>{r.steps.map((step,i)=><li key={i}><button className="recipe-step" aria-pressed={cooked.has(i)} onClick={()=>setCooked(toggle(cooked,i))}><span className="step-number">{cooked.has(i)?<Check size={14}/>:i+1}</span><span>{step}</span></button></li>)}</ol>:r.url?<a href={r.url} target="_blank" rel="noreferrer noopener">Open the original for the steps</a>:<span className="sub">No steps yet. Add them when you edit.</span>}
        {r.steps.length>0&&<span className="sub"><CheckSquare size={13}/> Tap steps as you cook. Checklist resets when you close.</span>}
      </div>
    </div>}
    <label className="field-row">Note<textarea className="field" defaultValue={r.note??''} placeholder="e.g. less salt next time" onBlur={e=>{if(e.target.value!==(r.note??''))void update({note:e.target.value||null});}}/></label>
    <div className="recipe-detail-footer">
      {r.url&&<a href={r.url} target="_blank" rel="noreferrer noopener" className="btn sm">Open original <ExternalLink size={13}/></a>}
      {r.status==='tried'&&!r.mine&&<button className="btn sm" onClick={()=>void update({status:'to_try'})}>Move to To try</button>}
      <button className="btn g sm" onClick={remove}><Trash2 size={14}/> Delete</button>
    </div>
  </Details>;
}
