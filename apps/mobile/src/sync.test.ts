import {beforeEach,describe,expect,it,vi} from 'vitest';
import type {Snapshot,Op} from './model';
vi.mock('./store',()=>({getOps:vi.fn(),mark:vi.fn(),acceptSnapshot:vi.fn()}));
vi.mock('./api',()=>({pull:vi.fn(),submit:vi.fn(),ApiError:class extends Error{constructor(public status:number,message:string){super(message)}}}));
import {sync} from './sync';
import {getOps,mark,acceptSnapshot} from './store';
import {pull,submit,ApiError} from './api';
const snapshot:Snapshot={user:{id:'u',displayName:'Test'},today:'2026-12-28',tasks:[],habits:{habits:[],days:[],restDays:[]}};
const c={origin:'https://test.example.ts.net',token:'test',user:snapshot.user};
const op:Op={id:'stable',state:'pending',command:{type:'task.create',task:{id:'new',title:'Test'}}};
beforeEach(()=>{vi.resetAllMocks();vi.mocked(getOps).mockResolvedValue([op]);vi.mocked(pull).mockResolvedValue(snapshot);});
describe('sync ordering and recovery',()=>{
 it('retains pending operation when network drops',async()=>{
  vi.mocked(submit).mockRejectedValue(new Error('Network unavailable'));
  expect(await sync(c)).toBe('offline');
  expect(mark).not.toHaveBeenCalled();expect(acceptSnapshot).not.toHaveBeenCalled();
 });
 it('accepts the new snapshot and removes only acknowledged ids',async()=>{
  vi.mocked(submit).mockResolvedValue({ok:true,result:{}});
  vi.mocked(getOps).mockResolvedValueOnce([op]).mockResolvedValueOnce([{...op,state:'sent'}]);
  expect(await sync(c)).toBe('synced');
  expect(submit).toHaveBeenCalledWith(c,op);expect(mark).toHaveBeenCalledWith('stable','sent');
  expect(acceptSnapshot).toHaveBeenCalledWith(snapshot,['stable']);
 });
 it('stops on conflict and does not discard the pending edit',async()=>{
  vi.mocked(submit).mockRejectedValue(new ApiError(409,'conflict'));
  vi.mocked(getOps).mockResolvedValueOnce([op]).mockResolvedValueOnce([{...op,state:'blocked'}]);
  expect(await sync(c)).toBe('conflict');expect(mark).toHaveBeenCalledWith('stable','blocked','conflict');
  expect(acceptSnapshot).toHaveBeenCalledWith(snapshot,[]);
 });
 it('does not remove sent operations if the server fails during the snapshot refresh',async()=>{
  vi.mocked(getOps).mockResolvedValue([{...op,state:'sent'}]);
  vi.mocked(pull).mockRejectedValue(new Error('network unavailable'));
  expect(await sync(c)).toBe('offline');expect(submit).not.toHaveBeenCalled();expect(acceptSnapshot).not.toHaveBeenCalled();
 });
});
