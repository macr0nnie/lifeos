import { describe, expect, it } from 'vitest';
import { datesFor, mean, recovery, weeklyChange } from './healthGoals';

describe('health goals', () => {
  it('leaves unknown days out of an average, but counts a real zero', () => {
    expect(mean([undefined, 0, 60])).toBe(30);
    expect(mean([undefined])).toBeUndefined();
  });
  it('compares finished weeks only, and needs numbers in both', () => {
    const today = '2027-01-15';
    const values = new Map(datesFor('2027-01-14', 14).map((d, i) => [d, i < 7 ? 120 : 60]));
    values.set(today, 1000);
    expect(weeklyChange(today, (d) => values.get(d))).toBe(-60);
    expect(weeklyChange(today, (d) => (d === today ? 1000 : undefined))).toBeUndefined();
  });
  it('compares the newest number with the days before it, not with itself', () => {
    const metrics = [60, 62, 64, 70].map((value, i) => ({ date: `2026-12-2${i}`, kind: 'resting_hr' as const, value }));
    expect(recovery(metrics, 'resting_hr', '2026-12-30')).toMatchObject({ latest: { value: 70 }, change: 8 });
    expect(recovery(metrics.slice(1), 'resting_hr', '2026-12-30').change).toBeUndefined();
  });
});
