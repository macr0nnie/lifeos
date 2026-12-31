export const APPEARANCE_KEY = 'lifeos-appearance';
export const FONTS = [
  ['geist', 'Geist Sans', 'Compact and neutral'],
  ['nunito', 'Nunito Sans', 'Soft and friendly'],
  ['dm', 'DM Sans', 'Clean and relaxed'],
  ['manrope', 'Manrope', 'Crisp and polished'],
  ['jakarta', 'Plus Jakarta Sans', 'Modern with personality'],
  ['lexend', 'Lexend', 'Open and spacious'],
] as const;
export interface Appearance {
  font: typeof FONTS[number][0];
  size: 'small' | 'default' | 'large';
  spacing: 'compact' | 'comfortable' | 'spacious';
  corners: 'original' | 'square' | 'soft' | 'rounded';
  headings: 'match' | 'journal' | 'bold';
  homeBackground: boolean;
}
export const APPEARANCE_DEFAULTS: Appearance = {
  font: 'geist', size: 'small', spacing: 'compact', corners: 'original', headings: 'match', homeBackground: false,
};

export function parseAppearance(raw: string | null): Appearance {
  let value: Partial<Appearance> = {};
  try { value = JSON.parse(raw ?? '{}') ?? {}; } catch { /* Invalid browser storage falls back to defaults. */ }
  const oneOf = <T extends string>(v: unknown, choices: readonly T[], fallback: T): T => choices.includes(v as T) ? v as T : fallback;
  return {
    font: oneOf(value.font, FONTS.map(([id]) => id), 'geist'),
    size: oneOf(value.size, ['small', 'default', 'large'], 'small'),
    spacing: oneOf(value.spacing, ['compact', 'comfortable', 'spacious'], 'compact'),
    corners: oneOf(value.corners, ['original', 'square', 'soft', 'rounded'], 'original'),
    headings: oneOf(value.headings, ['match', 'journal', 'bold'], 'match'),
    homeBackground: typeof value.homeBackground === 'boolean' ? value.homeBackground : false,
  };
}

export function applyAppearance(value: Appearance) {
  const root = document.documentElement;
  root.dataset.font = value.font;
  root.dataset.textSize = value.size;
  root.dataset.spacing = value.spacing;
  root.dataset.corners = value.corners;
  root.dataset.headings = value.headings;
  root.dataset.homeBackground = String(value.homeBackground);
}

// Runs before paint so a saved preference does not flash back to the default.
export const appearanceScript = `try{var a=JSON.parse(localStorage.getItem('${APPEARANCE_KEY}')||'{}')||{};var d=document.documentElement.dataset;d.font=a.font;d.textSize=a.size;d.spacing=a.spacing;d.corners=a.corners;d.headings=a.headings;d.homeBackground=String(a.homeBackground===true)}catch(e){document.documentElement.dataset.homeBackground='false'}`;
