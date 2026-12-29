import {describe,expect,it} from 'vitest';
import type {Recipe} from '@lifeos/shared';
import {recipeCollection,recipeFromText,recipeLines} from './recipe-collection';
const make=(id:string,patch:Partial<Recipe>={}):Recipe=>({id,name:id,url:null,mine:false,status:'to_try',rating:null,favourite:false,ingredients:[],steps:[],note:null,...patch});
describe('recipe collection',()=>{
  const recipes=[make('Pasta',{ingredients:['tomato, chopped'],note:'easy lunch'}),make('Soup',{status:'tried',rating:5,favourite:true,mine:true,ingredients:['tomato','tofu']}),make('Salad',{status:'tried',rating:3,ingredients:['lemon']})];
  it('searches all terms across title, ingredients and notes, preserving list filters',()=>{
    expect(recipeCollection(recipes,'all','tomato easy','recent').map(x=>x.id)).toEqual(['Pasta']);
    expect(recipeCollection(recipes,'favourites','tomato','recent').map(x=>x.id)).toEqual(['Soup']);
    expect(recipeCollection(recipes,'to_try','tofu','recent')).toEqual([]);
  });
  it('sorts without mutating the source and retains punctuation in an ingredient',()=>{
    expect(recipeCollection(recipes,'all','','rating').map(x=>x.id)).toEqual(['Soup','Salad','Pasta']);
    expect(recipeCollection(recipes,'all','','name').map(x=>x.id)).toEqual(['Pasta','Salad','Soup']);
    expect(recipes.map(x=>x.id)).toEqual(['Pasta','Soup','Salad']);
    expect(recipeLines('tomato, chopped\nlemon')).toEqual(['tomato, chopped','lemon']);
  });
  it('imports only structured pasted text, not guesses',()=>{
    expect(recipeFromText('Lentil soup\nIngredients\n- onion, chopped\n- lentils\nMethod\n1. Simmer\n2. Serve')).toEqual({name:'Lentil soup',ingredients:['onion, chopped','lentils'],steps:['Simmer','Serve']});
    expect(recipeFromText('A title but no headings')).toBeNull();
  });
});
