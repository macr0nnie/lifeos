import { describe, expect, it } from 'vitest';
import { sleepWeek, nightPosition } from './sleepWeekData';
describe('sleep week',()=>{
 it('keeps exactly seven wake days and never invents values',()=>{
  const days=sleepWeek([{date:'2026-12-30',kind:'sleep_deep_minutes',value:40},{date:'2026-12-30',kind:'sleep_awake_minutes',value:10},{date:'2026-12-30',kind:'sleep_minutes',value:400},{date:'2026-12-30',kind:'bedtime_minutes',value:0}], '2027-01-01');
  expect(days.map(d=>d.date)).toEqual(['2026-12-26','2026-12-27','2026-12-28','2026-12-29','2026-12-30','2026-12-31','2027-01-01']);
  expect(days[4]).toMatchObject({stagedSleep:40,stagedTotal:50,dailySleep:400,bed:0});
  expect(days[4]?.wake).toBeUndefined();expect(days[4]?.stages[1]?.minutes).toBeUndefined();expect(days[0]?.stagedTotal).toBeUndefined();
 });
 it('keeps explicit zero observations and excludes awake from sleep',()=>{
  const days=sleepWeek([{date:'2027-01-01',kind:'sleep_awake_minutes',value:30},{date:'2027-01-01',kind:'sleep_light_minutes',value:0}],'2027-01-01');expect(days[6]?.stagedSleep).toBe(0);expect(days[6]?.stagedTotal).toBe(30);
 });
 it('places late and early bedtimes adjacent across midnight',()=>{expect(Math.abs(nightPosition(1430)-nightPosition(10))).toBeLessThan(2);});
});
