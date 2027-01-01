import { expect, test } from 'vitest';
import { siteName } from './site';

test('each copy of LifeOS knows its name', () => {
  expect(siteName({ SITE: 'lifeos' })).toBe('Live');
  expect(siteName({ SITE: 'lifeos-live', SITE_ADDRESS: '' })).toBe('Live');
  expect(siteName({ SITE: 'lifeos', SITE_ADDRESS: 'example.org' })).toBe('Friends');
  expect(siteName({ SITE: 'lifeos-test' })).toBe('Test');
  expect(siteName({ SITE: 'lifeos-dev' })).toBe('Dev');
  expect(siteName({})).toBe('Dev');
});
