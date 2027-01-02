import { flavors as catppuccin } from '@catppuccin/palette';
import { EXTRA_PALETTES } from './extra-palettes';

const CATPPUCCIN_FLAVORS = ['latte', 'frappe', 'macchiato', 'mocha'] as const;
export const FLAVORS = [...CATPPUCCIN_FLAVORS, 'coffee-cream', 'rose-pine', 'rose-pine-moon', 'rose-pine-dawn', 'pink-cat-boo', 'forest', 'pink-macaron', 'cloud'] as const;
export type Flavor = (typeof FLAVORS)[number];

export const SELECTABLE_FLAVORS = ['latte', 'mocha', 'coffee-cream', 'forest', 'pink-macaron', 'cloud', 'rose-pine', 'rose-pine-dawn', 'pink-cat-boo'] as const satisfies readonly Flavor[];
export const LEGACY_THEME_ALIASES = { frappe: 'mocha', macchiato: 'mocha', 'rose-pine-moon': 'rose-pine' } as const;

export const canonicalTheme = (flavor: Flavor): Flavor => Object.hasOwn(LEGACY_THEME_ALIASES, flavor)
  ? LEGACY_THEME_ALIASES[flavor as keyof typeof LEGACY_THEME_ALIASES] : flavor;

export const THEME_DETAILS = {
  latte: { label:'Latte', hint:'Light', family:'Catppuccin', scheme:'light' },
  frappe: { label:'Frappé', hint:'Soft dark', family:'Catppuccin', scheme:'dark' },
  macchiato: { label:'Macchiato', hint:'Dim dark', family:'Catppuccin', scheme:'dark' },
  mocha: { label:'Mocha', hint:'Deep dark', family:'Catppuccin', scheme:'dark' },
  'coffee-cream': { label:'Coffee & Cream', hint:'Ivory, espresso and caramel', family:'LifeOS', scheme:'light' },
  'rose-pine': { label:'Rosé Pine', hint:'Original dark', family:'Rosé Pine', scheme:'dark' },
  'rose-pine-moon': { label:'Rosé Pine Moon', hint:'Soft dark', family:'Rosé Pine', scheme:'dark' },
  'rose-pine-dawn': { label:'Rosé Pine Dawn', hint:'Warm light', family:'Rosé Pine', scheme:'light' },
  'pink-cat-boo': { label:'Pink Cat Boo', hint:'Rose pink and lilac', family:'Pink Cat Boo', scheme:'dark' },
  forest: { label:'Forest', hint:'Moss, woodland and sage', family:'LifeOS', scheme:'dark' },
  'pink-macaron': { label:'Pink Macaron', hint:'Blush, cream and berry', family:'LifeOS', scheme:'light' },
  cloud: { label:'Cloud', hint:'Sky blue and soft white', family:'LifeOS', scheme:'light' },
} as const satisfies Record<Flavor,{label:string;hint:string;family:string;scheme:'light'|'dark'}>;

export const isLightTheme = (flavor: Flavor): boolean => THEME_DETAILS[flavor].scheme === 'light';
const isExtra = (flavor: Flavor): flavor is keyof typeof EXTRA_PALETTES => Object.hasOwn(EXTRA_PALETTES,flavor);

// Keep all original CSS names so even existing charts and widgets follow the new palette.
export const colors = (flavor: Flavor): Record<string, string> => isExtra(flavor)
  ? { ...EXTRA_PALETTES[flavor] }
  : Object.fromEntries(catppuccin[flavor].colorEntries.map(([name,c])=>[name,c.hex]));

// Preserve the original Catppuccin roles exactly. New light palettes use readable
// interaction shades; original Rosé Pine colors remain available by their own names.
export const roles = (flavor: Flavor): Record<string, string> => {
  const accent = flavor.startsWith('rose-pine') ? 'var(--rosewater)' : flavor === 'pink-cat-boo' ? 'var(--pink)' : flavor === 'cloud' ? 'var(--sapphire)' : 'var(--mauve)';
  return {
    muted: isLightTheme(flavor) ? 'var(--subtext1)' : 'var(--subtext0)',
    acc:accent,
    'acc-soft': `color-mix(in srgb, ${accent} 16%, transparent)`,
    'on-acc':'var(--base)',
    select:'color-mix(in srgb, var(--overlay2) 25%, transparent)',
    focus:'var(--lavender)',
    'control-border': ['forest', 'pink-macaron', 'cloud'].includes(flavor) ? 'var(--overlay0)' : 'var(--surface1)',
    ok:'var(--green)',
    warn:'var(--yellow)',
    bad:'var(--red)',
    link:'var(--blue)',
    'money-card': flavor === 'latte' ? 'color-mix(in srgb, var(--base) 35%, white)'
      : isLightTheme(flavor) ? 'var(--paper)' : 'color-mix(in srgb, var(--surface0) 45%, var(--base))',
  };
};

export const space = [0, 2, 4, 8, 12, 16, 24, 32, 40, 48] as const;
export const fontSize = { xs: 11, sm: 12, md: 13, base: 14, lg: 15, xl: 17, h2: 20, h1: 30 } as const;
export const radius = { sm: 4, md: 6, lg: 8, card: 14, pill: 999 } as const;

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const light = (hex: string) => {
  const [r, g, b] = rgb(hex).map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
export const contrast = (a: string, b: string) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x! + 0.05) / (y! + 0.05); };

const ACCENTS = ['rosewater', 'flamingo', 'pink', 'mauve', 'red', 'maroon', 'peach', 'yellow', 'green', 'teal', 'sky', 'sapphire', 'blue', 'lavender'] as const;
/** Each accent as small text: darkened (light themes) or lightened (dark themes) until it reads at 4.5 to 1 on every pane and control. */
export function textColors(flavor: Flavor): Record<string, string> {
  const c = colors(flavor);
  const panes = [c.base!, c.mantle!, c.crust!, c.surface0!];
  const end = isLightTheme(flavor) ? 0 : 255;
  const readable = (from: string) => {
    for (let mix = 0; mix < 1; mix += 0.02) {
      const hex = `#${rgb(from).map((v) => Math.round(v + (end - v) * mix).toString(16).padStart(2, '0')).join('')}`;
      if (panes.every((p) => contrast(hex, p) >= 4.5)) return hex;
    }
    return c.text!;
  };
  const accents = Object.fromEntries(ACCENTS.map((name) => [`${name}-text`, readable(c[name]!)]));
  const role = (name: string) => `var(${roles(flavor)[name]!.slice(4, -1)}-text)`;
  return { ...accents, ...Object.fromEntries(['acc', 'ok', 'warn', 'bad', 'link'].map((name) => [`${name}-text`, role(name)])) };
}

// CSS custom properties for one flavour, e.g. `--base: #1e1e2e;`.
export function cssVars(flavor: Flavor): string {
  return [...Object.entries(colors(flavor)), ...Object.entries(textColors(flavor)), ...Object.entries(roles(flavor))].map(([k, v]) => `--${k}: ${v};`).join(' ');
}
