import { describe, expect, it } from 'vitest';
import { APPEARANCE_DEFAULTS, appearanceScript, parseAppearance } from '../../../lib/appearance';

describe('saved appearance', () => {
  it('recovers missing, malformed and outdated preferences', () => {
    for (const raw of [null, '{', 'null', '42', '[]', '{"font":"removed","size":"huge","homeBackground":"false"}']) {
      expect(parseAppearance(raw)).toEqual(APPEARANCE_DEFAULTS);
    }
    expect(parseAppearance('{"font":"nunito","homeBackground":false}')).toEqual({ ...APPEARANCE_DEFAULTS, font: 'nunito', homeBackground: false });
  });

  it('restores all saved options before the app mounts', () => {
    const value = { font: 'manrope', size: 'large', spacing: 'spacious', corners: 'square', headings: 'journal', homeBackground: false };
    const dataset: Record<string, string> = {};
    const restore = new Function('localStorage', 'document', appearanceScript);
    restore({ getItem: () => JSON.stringify(value) }, { documentElement: { dataset } });
    expect(dataset).toEqual({ font: 'manrope', textSize: 'large', spacing: 'spacious', corners: 'square', headings: 'journal', homeBackground: 'false' });
  });

  it('handles unavailable storage without preventing the page from loading', () => {
    const restore = new Function('localStorage', 'document', appearanceScript);
    expect(() => restore({ getItem: () => { throw new Error('Storage blocked'); } }, { documentElement: { dataset: {} } })).not.toThrow();
  });
});
