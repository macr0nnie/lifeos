import { describe, expect, it } from 'vitest';
import { parseTheme, resolveTheme } from '../lib/theme';

describe('theme preference', () => {
  it('accepts all current flavors and treats malformed or absent preferences as System', () => {
    for (const flavor of ['latte', 'mocha','coffee-cream','rose-pine','rose-pine-dawn','pink-cat-boo','forest','pink-macaron','cloud']) expect(parseTheme(flavor)).toBe(flavor);
    for (const bad of [null, '', 'invalid', 'system']) expect(parseTheme(bad)).toBe('system');
  });
  it('maps retired options to the equivalent canonical theme', () => {
    expect(parseTheme('frappe')).toBe('mocha');
    expect(parseTheme('macchiato')).toBe('mocha');
    expect(parseTheme('rose-pine-moon')).toBe('rose-pine');
  });
  it('follows the device only in System mode', () => {
    expect(resolveTheme('system', true)).toBe('latte');
    expect(resolveTheme('system', false)).toBe('mocha');
    expect(resolveTheme('frappe', true)).toBe('mocha');
    expect(resolveTheme('latte', false)).toBe('latte');
    expect(resolveTheme('coffee-cream',false)).toBe('coffee-cream');
    expect(resolveTheme('pink-cat-boo',true)).toBe('pink-cat-boo');
  });
});
