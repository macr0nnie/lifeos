import { expect, it } from 'vitest';
import { whereToOpen } from './pageLinks';

it('keeps only the paired LifeOS address inside the app', () => {
  const origin = 'https://home.example.ts.net';
  expect(whereToOpen(origin + '/money', origin)).toBe('here');
  for (const url of ['https://home.example.ts.net.evil.com/', 'https://home.example.ts.net@evil.com/', 'http://home.example.ts.net/', 'https://home.example.ts.net:8443/', 'mailto:a@b.c']) expect(whereToOpen(url, origin), url).toBe('outside');
  for (const url of ['intent://x#Intent;end', 'file:///data/x', 'javascript:alert(1)', 'nonsense']) expect(whereToOpen(url, origin), url).toBe('nowhere');
});
