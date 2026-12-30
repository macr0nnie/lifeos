import { Beef, CakeSlice, Coffee, CookingPot, Croissant, Drumstick, EggFried, Fish, Pizza, Salad, Sandwich, Soup, type LucideIcon } from 'lucide-react';
import type { Recipe } from '@lifeos/shared';

const DISHES: [RegExp, LucideIcon, string][] = [
  [/soup|stew|broth|ramen|pho|curry|dal|chilli con|noodle/i, Soup, 'peach'], [/pizza|flatbread/i, Pizza, 'red'], [/salad|bowl|greens|veg/i, Salad, 'green'],
  [/cake|cookie|brownie|dessert|pie|pudding|tart/i, CakeSlice, 'pink'], [/bread|croissant|bun|scone|muffin|pancake|waffle/i, Croissant, 'yellow'],
  [/egg|omelet|breakfast|shakshuka/i, EggFried, 'yellow'], [/fish|salmon|tuna|shrimp|prawn|cod/i, Fish, 'sapphire'], [/chicken|turkey|wings/i, Drumstick, 'peach'],
  [/beef|steak|burger|pork|lamb/i, Beef, 'maroon'], [/sandwich|toast|wrap|taco|burrito/i, Sandwich, 'teal'], [/coffee|latte|tea|smoothie|drink/i, Coffee, 'rosewater'],
];

/** A picture for a recipe, drawn from the dish its name gives away. It steams while you point at the card. */
export function Dish({ recipe }: { recipe: Pick<Recipe, 'name' | 'id'> }) {
  const [, Icon, color] = DISHES.find(([words]) => words.test(recipe.name)) ?? [, CookingPot, ['lavender', 'peach', 'teal', 'mauve'][recipe.name.length % 4]!] as const;
  return (
    <span className="dish" style={{ '--c': `var(--${color})` } as React.CSSProperties} aria-hidden>
      <svg className="steam" viewBox="0 0 40 22"><path d="M10 20q-5-5 0-9t0-9M20 20q-5-5 0-9t0-9M30 20q-5-5 0-9t0-9" /></svg>
      <Icon size={38} strokeWidth={1.5} />
    </span>
  );
}

const SOURCES: Record<string, [string, string]> = { 'tiktok.com': ['TikTok', 'teal'], 'instagram.com': ['Instagram', 'pink'], 'youtube.com': ['YouTube', 'red'], 'youtu.be': ['YouTube', 'red'], 'pinterest.com': ['Pinterest', 'maroon'] };

export function Source({ recipe: r }: { recipe: Pick<Recipe, 'mine' | 'url'> }) {
  const host = r.url && new URL(r.url).hostname.replace(/^(www|m|vm)\./, '');
  const [name, color] = r.mine || !host ? ['Your recipe', 'mauve'] : SOURCES[host] ?? [host, 'blue'];
  return <span className="chip tint" style={{ '--c': `var(--${color})` } as React.CSSProperties}>{name}</span>;
}
