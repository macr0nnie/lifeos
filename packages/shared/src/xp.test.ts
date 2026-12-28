import { expect, it } from 'vitest';
import { xpLevel } from './xp';

it('starts at level 1 and goes up every 100 XP', () => {
  expect([0, 99, 100, 250].map(xpLevel)).toEqual([{ level: 1, into: 0 }, { level: 1, into: 99 }, { level: 2, into: 0 }, { level: 3, into: 50 }]);
});
