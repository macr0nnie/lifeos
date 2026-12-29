import { describe, expect, it } from 'vitest';
import { parseTheme, resolveTheme } from '../lib/theme';

describe('theme preference', () => {
  it('accepts all four flavors and treats malformed or absent preferences as System', () => {
    for (const flavor of ['latte', 'frappe', 'macchiato', 'mocha']) expect(parseTheme(flavor)).toBe(flavor);
    for (const bad of [null, '', 'invalid', 'system']) expect(parseTheme(bad)).toBe('system');
  });
  it('follows the device only in System mode', () => {
    expect(resolveTheme('system', true)).toBe('latte');
    expect(resolveTheme('system', false)).toBe('mocha');
    expect(resolveTheme('frappe', true)).toBe('frappe');
    expect(resolveTheme('latte', false)).toBe('latte');
  });
});
