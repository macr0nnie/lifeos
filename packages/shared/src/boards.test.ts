import { expect, it } from 'vitest';
import { PinPatch } from './boards';

it('cleans tags and refuses links that are not web pages', () => {
  expect(PinPatch.parse({ tags: ['#Kitchen', ' kitchen ', 'warm light', '#'] })).toEqual({ tags: ['kitchen', 'warm light'] });
  expect(PinPatch.safeParse({ url: 'javascript:alert(1)' }).success).toBe(false);
});
