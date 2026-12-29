import { describe, expect, it } from 'vitest';
import { dateKey, sleepDetails, sensorAverage, sessionCount } from './expandedHealth';
describe('expanded watch metrics',()=>{
 it('assigns overnight stages to wake day, no duplicate session sums',()=>{
   const start=new Date(2026,0,1,23),end=new Date(2026,0,2,7),mid=new Date(2026,0,2,1);
   const record={startTime:start.toISOString(),endTime:end.toISOString(),stages:[{startTime:start.toISOString(),endTime:mid.toISOString(),stage:5}]};
   expect(sleepDetails([record,record],dateKey(end))).toEqual({bedtime_minutes:1380,wake_minutes:420,sleep_deep_minutes:120});
   expect(sleepDetails([record],dateKey(start))).toEqual({});
 });
 it('keeps unknown stages absent and avoids overlapping stages',()=>{
   const start=new Date(2026,0,1,23),end=new Date(2026,0,2,7);
   const record={startTime:start.toISOString(),endTime:end.toISOString(),stages:[{startTime:start.toISOString(),endTime:end.toISOString(),stage:5},{startTime:start.toISOString(),endTime:end.toISOString(),stage:6}]};
   expect(sleepDetails([record],dateKey(end))).toEqual({bedtime_minutes:1380,wake_minutes:420});
 });
 it('dedupes raw sensor times and avoids combining origins',()=>{
   const t='2026-01-01T00:00:00Z', t2='2026-01-01T01:00:00Z';
   expect(sensorAverage([{time:t,value:50,origin:'watch'},{time:t,value:50,origin:'watch'},{time:t2,value:60,origin:'watch'},{time:t,value:100,origin:'other'}],1,1000)).toBe(55);
   expect(sensorAverage([],1,100)).toBeUndefined();
 });
 it('merges overlapping workout count',()=>{
  expect(sessionCount([{startTime:'2026-01-01T00:00Z',endTime:'2026-01-01T01:00Z'},{startTime:'2026-01-01T00:30Z',endTime:'2026-01-01T01:30Z'},{startTime:'2026-01-01T02:00Z',endTime:'2026-01-01T03:00Z'}])).toBe(2);
 });
});
