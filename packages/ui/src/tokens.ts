import { flavors as catppuccin } from '@catppuccin/palette';

// Latte is the light flavour; the other three are dark.
export const FLAVORS = ['latte', 'frappe', 'macchiato', 'mocha'] as const;
export type Flavor = (typeof FLAVORS)[number];

// The official Catppuccin colours, by their own names: base, mantle, crust, surface0-2, overlay0-2, subtext0-1, text, mauve…
export const colors = (flavor: Flavor): Record<string, string> =>
  Object.fromEntries(catppuccin[flavor].colorEntries.map(([name, c]) => [name, c.hex]));

// Roles from the Catppuccin style guide (docs/style-guide.md), with mauve as the accent.
// Latte's subtext0 is under 4.5:1 on base, so secondary text there uses subtext1 (the guide puts legibility first).
export const roles = (flavor: Flavor): Record<string, string> => ({
  muted: flavor === 'latte' ? 'var(--subtext1)' : 'var(--subtext0)',
  acc: 'var(--mauve)',
  'acc-soft': 'color-mix(in srgb, var(--mauve) 16%, transparent)',
  'on-acc': 'var(--base)',
  select: 'color-mix(in srgb, var(--overlay2) 25%, transparent)',
  focus: 'var(--lavender)',
  ok: 'var(--green)',
  warn: 'var(--yellow)',
  bad: 'var(--red)',
  link: 'var(--blue)',
});

export const space = [0, 2, 4, 8, 12, 16, 24, 32, 40, 48] as const;
export const fontSize = { xs: 11, sm: 12, md: 13, base: 14, lg: 15, xl: 17, h2: 20, h1: 30 } as const;
export const radius = { sm: 4, md: 6, lg: 8, card: 14, pill: 999 } as const;

// CSS custom properties for one flavour, e.g. `--base: #1e1e2e;`.
export function cssVars(flavor: Flavor): string {
  return [...Object.entries(colors(flavor)), ...Object.entries(roles(flavor))].map(([k, v]) => `--${k}: ${v};`).join(' ');
}
