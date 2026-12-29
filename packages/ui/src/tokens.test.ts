import { describe, expect, it } from 'vitest';
import { colors, cssVars, FLAVORS, roles, THEME_DETAILS, isLightTheme } from './tokens';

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
    for (const f of FLAVORS) {
      const c = colors(f);
      for (const bg of [c.base!, c.mantle!, c.crust!]) {
        expect(contrast(c.text!, bg)).toBeGreaterThanOrEqual(4.5);
        const muted = c[roles(f).muted!.slice(6, -1)]!;
        expect(contrast(muted, bg)).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
  it('keeps all existing themes and adds accurate, complete palette mappings', () => {
    expect(FLAVORS).toEqual(['latte','frappe','macchiato','mocha','coffee-cream','rose-pine','rose-pine-moon','rose-pine-dawn','pink-cat-boo']);
    expect(colors('rose-pine')).toMatchObject({base:'#191724',rose:'#ebbcba',pine:'#31748f',iris:'#c4a7e7'});
    expect(colors('rose-pine-moon')).toMatchObject({base:'#232136',rose:'#ea9a97'});
    expect(colors('rose-pine-dawn')).toMatchObject({base:'#faf4ed',paper:'#fffaf3',rose:'#d7827e'});
    expect(colors('pink-cat-boo')).toMatchObject({base:'#202330',text:'#fff0f5',pink:'#fe7c8e'});
    expect(colors('coffee-cream')).toMatchObject({base:'#f7f0e6',mauve:'#805135'});
    expect(FLAVORS.filter(isLightTheme)).toEqual(['latte','coffee-cream','rose-pine-dawn']);
    for(const f of FLAVORS){
      const c=colors(f);
      expect(THEME_DETAILS[f].label).toBeTruthy();
      for (const token of Object.keys(colors('mocha'))) expect(c[token]).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });

  it('new palettes have readable controls, semantic labels and focus on primary panes',()=>{
    for(const f of FLAVORS.slice(4)){
      const c=colors(f),r=roles(f);
      const role=(name:string)=>c[r[name]!.slice(6,-1)]!;
      expect(contrast(role('acc'),role('on-acc'))).toBeGreaterThanOrEqual(4.5);
      for(const bg of [c.base!,c.mantle!,c.crust!,c.surface0!]){
        for(const fg of [c.text!,role('muted'),c.subtext1!,role('link'),role('ok'),role('warn'),role('bad')]) expect(contrast(fg,bg)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(role('focus'),bg)).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it('renders colours and roles as css variables', () => {
    expect(cssVars('mocha')).toContain('--base: #1e1e2e;');
    expect(cssVars('mocha')).toContain('--acc: var(--mauve);');
  });
});
