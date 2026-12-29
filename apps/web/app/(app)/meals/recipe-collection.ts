import type { Recipe } from '@lifeos/shared';

export type RecipeTab = 'all' | 'to_try' | 'tried' | 'favourites' | 'mine';
export type RecipeSort = 'recent' | 'name' | 'rating';
export const recipeHost = (url: string | null) => {
  if (!url) return 'Saved recipe';
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return 'Saved link'; }
};
export const TABS: {id:RecipeTab;label:string;show:(r:Recipe)=>boolean}[] = [
  {id:'all',label:'All',show:()=>true},
  {id:'to_try',label:'To try',show:r=>r.status==='to_try'},
  {id:'tried',label:'Tried',show:r=>r.status==='tried'},
  {id:'favourites',label:'Favourites',show:r=>r.favourite},
  {id:'mine',label:'My own',show:r=>r.mine},
];
export function recipeCollection(recipes: Recipe[], tab:RecipeTab, query:string, sort:RecipeSort) {
  const words = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const matches = recipes.filter(TABS.find(t=>t.id===tab)!.show).filter(r=>{
    const text = [r.name, recipeHost(r.url),...r.ingredients,...r.steps,r.note??''].join(' ').toLocaleLowerCase();
    return words.every(word=>text.includes(word));
  });
  return sort==='recent'?matches.reverse():matches.sort((a,b)=>sort==='rating'?(b.rating??0)-(a.rating??0)||a.name.localeCompare(b.name):a.name.localeCompare(b.name));
}
// Edit one item per line so commas in an existing ingredient or instruction remain intact.
export const recipeLines = (text:string) => text.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);

/** Import only user-pasted text with explicit headings; never retrieve the source page. */
export function recipeFromText(text:string):{name:string;ingredients:string[];steps:string[]}|null {
  const lines=recipeLines(text);
  const ingredientHeading=lines.findIndex(x=>/^ingredients\s*:?$/i.test(x));
  const stepHeading=lines.findIndex(x=>/^(steps|instructions|method|directions)\s*:?$/i.test(x));
  if(ingredientHeading<1||stepHeading<=ingredientHeading+1||stepHeading>=lines.length-1)return null;
  const name=lines[0]!.replace(/^title\s*:\s*/i,'');
  const ingredients=lines.slice(ingredientHeading+1,stepHeading).map(x=>x.replace(/^[-•*]\s+/,''));
  const steps=lines.slice(stepHeading+1).map(x=>x.replace(/^(?:\d+[.)]|[-•*])\s+/,''));
  return name&&ingredients.length&&steps.length?{name,ingredients,steps}:null;
}
