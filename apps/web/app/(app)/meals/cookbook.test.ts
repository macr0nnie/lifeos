import { expect, it } from 'vitest';
import type { Recipe } from '@lifeos/shared';
import { cookbook } from './cookbook';

const recipe = (name: string, more: Partial<Recipe> = {}): Recipe => ({ id: name, name, url: null, mine: false, status: 'tried', rating: null, favourite: false, ingredients: [], steps: [], note: null, ...more });
const all = [
  recipe('Soup', { ingredients: ['200 g red lentils'], rating: 3, mine: true }),
  recipe('Curry', { url: 'https://www.food.test/curry', steps: ['Fry the Lentils'], rating: 5 }),
  recipe('Bread', { status: 'to_try', note: 'less salt' }),
];
const names = (...args: [Parameters<typeof cookbook>[1], string, Parameters<typeof cookbook>[3]]) => cookbook(all, ...args).map((r) => r.name);

it('finds recipes by every word, wherever it is written', () => {
  expect(names('all', 'lentils', 'recent')).toEqual(['Curry', 'Soup']);
  expect(names('all', ' RED  lentils ', 'recent')).toEqual(['Soup']);
  expect(names('all', 'food.test', 'recent')).toEqual(['Curry']);
  expect(names('to_try', 'lentils', 'recent')).toEqual([]);
});

it('sorts by newest, name or stars, and leaves the list it got alone', () => {
  expect(names('all', '', 'recent')).toEqual(['Bread', 'Curry', 'Soup']);
  expect(names('all', '', 'name')).toEqual(['Bread', 'Curry', 'Soup']);
  expect(names('all', '', 'rating')).toEqual(['Curry', 'Soup', 'Bread']);
  expect(all.map((r) => r.name)).toEqual(['Soup', 'Curry', 'Bread']);
});
