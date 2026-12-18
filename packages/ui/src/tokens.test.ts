import { describe, expect, it } from 'vitest';
import { cssVars, latte, mocha } from './tokens';

/** WCAG relative luminance and contrast, to keep body text readable in both flavours. */
const lum = (hex: string) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
};
const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x! + 0.05) / (y! + 0.05); };

describe('tokens', () => {
  it('both flavours define the same roles', () => {
    expect(Object.keys(latte).sort()).toEqual(Object.keys(mocha).sort());
  });
  it('text and secondary text meet WCAG AA on panels', () => {
    for (const t of [mocha, latte]) {
      expect(contrast(t.text, t.base)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t.sub1, t.base)).toBeGreaterThanOrEqual(4.5);
    }
  });
  it('renders css variables', () => {
    expect(cssVars('mocha')).toContain('--base: #1e1e2e;');
  });
});
