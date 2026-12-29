import { flavors as catppuccin } from '@catppuccin/palette';
import { EXTRA_PALETTES } from './extra-palettes';

const CATPPUCCIN_FLAVORS = ['latte', 'frappe', 'macchiato', 'mocha'] as const;
export const FLAVORS = [...CATPPUCCIN_FLAVORS, 'coffee-cream', 'rose-pine', 'rose-pine-moon', 'rose-pine-dawn', 'pink-cat-boo'] as const;
export type Flavor = (typeof FLAVORS)[number];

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
  const accent = flavor.startsWith('rose-pine') ? 'var(--rosewater)' : flavor === 'pink-cat-boo' ? 'var(--pink)' : 'var(--mauve)';
  return {
    muted: isLightTheme(flavor) ? 'var(--subtext1)' : 'var(--subtext0)',
    acc:accent,
    'acc-soft': `color-mix(in srgb, ${accent} 16%, transparent)`,
    'on-acc':'var(--base)',
    select:'color-mix(in srgb, var(--overlay2) 25%, transparent)',
    focus:'var(--lavender)',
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

// CSS custom properties for one flavour, e.g. `--base: #1e1e2e;`.
export function cssVars(flavor: Flavor): string {
  return [...Object.entries(colors(flavor)), ...Object.entries(roles(flavor))].map(([k, v]) => `--${k}: ${v};`).join(' ');
}
