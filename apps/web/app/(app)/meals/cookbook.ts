import type { Recipe } from '@lifeos/shared';

export type Tab = 'all' | 'to_try' | 'tried' | 'favourites' | 'mine';
export type Sort = 'recent' | 'name' | 'rating';

export const TABS: { id: Tab; label: string; show: (r: Recipe) => boolean }[] = [
  { id: 'all', label: 'All', show: () => true },
  { id: 'to_try', label: 'To try', show: (r) => r.status === 'to_try' },
  { id: 'tried', label: 'Tried', show: (r) => r.status === 'tried' },
  { id: 'favourites', label: 'Favourites', show: (r) => r.favourite },
  { id: 'mine', label: 'My own', show: (r) => r.mine },
];

/** The recipes of a tab that hold every word typed, in their name, website, ingredients, steps or note. `recipes` come oldest first. */
export function cookbook(recipes: Recipe[], tab: Tab, find: string, sort: Sort) {
  const words = find.toLowerCase().split(/\s+/).filter(Boolean);
  const list = recipes.filter(TABS.find((t) => t.id === tab)!.show).filter((r) => {
    const text = [r.name, r.url && new URL(r.url).hostname, ...r.ingredients, ...r.steps, r.note].join(' ').toLowerCase();
    return words.every((w) => text.includes(w));
  }).reverse();
  if (sort === 'name') list.sort((a, b) => a.name.localeCompare(b.name));
  if (sort === 'rating') list.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
  return list;
}
