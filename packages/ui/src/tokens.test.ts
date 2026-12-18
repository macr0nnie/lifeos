import { describe, expect, it } from 'vitest';
import { colors, cssVars, roles } from './tokens';

// WCAG relative luminance and contrast, to keep text readable in both flavours.
const lum = (hex: string) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
};
const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x! + 0.05) / (y! + 0.05); };

describe('tokens', () => {
  it('uses the official palette', () => {
    expect(colors('mocha')).toMatchObject({ base: '#1e1e2e', mauve: '#cba6f7', sky: '#89dceb' });
    expect(colors('latte')).toMatchObject({ base: '#eff1f5', mauve: '#8839ef' });
  });
  it('text and label text meet WCAG AA on every background pane', () => {
    for (const f of ['mocha', 'latte'] as const) {
      const c = colors(f);
      for (const bg of [c.base!, c.mantle!, c.crust!]) {
        expect(contrast(c.text!, bg)).toBeGreaterThanOrEqual(4.5);
        const muted = c[roles(f).muted!.slice(6, -1)]!;
        expect(contrast(muted, bg)).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
  it('renders colours and roles as css variables', () => {
    expect(cssVars('mocha')).toContain('--base: #1e1e2e;');
    expect(cssVars('mocha')).toContain('--acc: var(--mauve);');
  });
});
