import { describe, expect, it } from 'vitest';
import { habitDay, makeDayChange, project, type Snapshot, type Op } from './model';
const date='2026-12-28';
const snapshot:Snapshot={user:{id:'u',displayName:'Test'},today:date,tasks:[{id:'t',title:'Read',status:'todo'}],habits:{habits:[{id:'h',name:'Water',kind:'amount',target:3,step:1,unit:'bottle',steps:null,archivedAt:null,autoFrom:null,startDate:date,schedule:'daily',weekdays:null}],days:[],restDays:[]}};
describe('offline projection',()=>{
  it('projects queued task edits after reload without mutating the saved server snapshot',()=>{
    const ops:Op[]=[{id:'o1',state:'pending',command:{type:'task.complete',taskId:'t',today:date,expectedStatus:'todo'}},{id:'o2',state:'sent',command:{type:'task.create',task:{id:'new',title:'Walk'}}}];
    const recovered=project(snapshot,JSON.parse(JSON.stringify(ops)));
    expect(recovered.tasks.find(t=>t.id==='t')?.status).toBe('done');
    expect(recovered.tasks.filter(t=>t.id==='new')).toHaveLength(1);
    expect(snapshot.tasks[0]?.status).toBe('todo');
  });
  it('does not duplicate a previously sent create if the new snapshot already has it',()=>{
    const server={...snapshot,tasks:[...snapshot.tasks,{id:'new',title:'Walk',status:'todo' as const}]};
    expect(project(server,[{id:'o',state:'sent',command:{type:'task.create',task:{id:'new',title:'Walk'}}}]).tasks.filter(t=>t.id==='new')).toHaveLength(1);
  });
  it('two bottle taps use the previous local value and keep one shared habit count',()=>{
    const h=snapshot.habits.habits[0]!;
    const first=makeDayChange(snapshot,h,date,1,null);
    const one=project(snapshot,[{id:'o1',state:'pending',command:first}]);
    const second=makeDayChange(one,h,date,2,null);
    expect(second).toMatchObject({expectedValue:1,value:2,expectedStepsDone:null});
    expect(habitDay(project(snapshot,[{id:'o1',state:'pending',command:first},{id:'o2',state:'pending',command:second}]),'h',date).value).toBe(2);
  });
  it('keeps a conflicting offline edit visible until explicitly discarded',()=>{
    const h=snapshot.habits.habits[0]!;
    const operation:Op={id:'blocked',state:'blocked',command:makeDayChange(snapshot,h,date,2,null)};
    expect(habitDay(project(snapshot,[operation]),'h',date).value).toBe(2);
    expect(habitDay(project(snapshot,[]),'h',date).value).toBe(0);
  });
});
