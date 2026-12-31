import {beforeEach,describe,expect,it,vi} from 'vitest';
const kv=vi.hoisted(()=>new Map<string,unknown>());
const m=vi.hoisted(()=>({connection:vi.fn(),access:vi.fn(),read:vi.fn(),health:vi.fn(),screen:vi.fn(),permission:vi.fn(),observe:vi.fn(),register:vi.fn(),unregister:vi.fn()}));
vi.mock('expo-task-manager',()=>({defineTask:vi.fn()}));
vi.mock('expo-background-task',()=>({registerTaskAsync:m.register,unregisterTaskAsync:m.unregister,BackgroundTaskResult:{Success:1,Failed:2}}));
vi.mock('./store',()=>({getConnection:m.connection,getValue:async(k:string)=>kv.get(k)??null,setValue:async(k:string,v:unknown)=>{kv.set(k,v);}}));
vi.mock('./api',()=>({healthUpload:m.health,screenUpload:m.screen}));
vi.mock('./healthConnect',()=>({backgroundHealthAccess:m.access,readHealthConnectMetrics:m.read}));
vi.mock('./screenTime',()=>({screenPermission:m.permission,observeScreen:m.observe}));
import {runBackgroundSync,setBackgroundSync} from './backgroundSync';

const c={origin:'https://test.example.ts.net',token:'test',user:{id:'u',displayName:'Test'}};
const metrics=[{date:'2026-12-31',kind:'steps',value:1}];
const text=()=>(kv.get('backgroundRun') as {text:string}|undefined)?.text;
beforeEach(()=>{
  vi.resetAllMocks();kv.clear();
  kv.set('backgroundSync',true).set('healthConsent',true).set('screenConsent',c.origin+'|u');
  m.connection.mockResolvedValue(c);m.access.mockResolvedValue('allowed');m.permission.mockResolvedValue(true);
  m.read.mockResolvedValue({status:'ready',granted:['Steps'],failed:[],payload:{timeZone:'UTC',metrics}});
  const now=new Date(),date=[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
  m.observe.mockResolvedValue({timeZone:'UTC',observedAt:now.toISOString(),days:[{date,apps:[]}]});
});
describe('background sync',()=>{
  it('sends health and screen time and records the run',async()=>{
    expect(await runBackgroundSync()).toBe(true);
    expect(m.health).toHaveBeenCalledOnce();expect(m.screen).toHaveBeenCalledOnce();
    expect(text()).toBe('Sent health and screen time.');
  });
  it('reads and sends nothing once it is turned off',async()=>{
    await setBackgroundSync(false);
    await runBackgroundSync();
    expect(m.unregister).toHaveBeenCalledOnce();
    for(const f of [m.read,m.observe,m.health,m.screen])expect(f).not.toHaveBeenCalled();
  });
  it('leaves out what the owner paused or Android does not allow',async()=>{
    kv.set('screenConsent',null);m.access.mockResolvedValue('denied');
    await runBackgroundSync();
    for(const f of [m.read,m.observe,m.health,m.screen])expect(f).not.toHaveBeenCalled();
    expect(text()).toBe('Nothing to send.');
  });
  it('does not upload when it is turned off during the read',async()=>{
    m.read.mockImplementation(async()=>{kv.set('backgroundSync',false);return {status:'ready',granted:['Steps'],failed:[],payload:{timeZone:'UTC',metrics}};});
    await runBackgroundSync();
    expect(m.health).not.toHaveBeenCalled();expect(m.observe).not.toHaveBeenCalled();expect(text()).toBeUndefined();
  });
  it('keeps unsent screen time and still sends the rest when an upload fails',async()=>{
    m.health.mockRejectedValue(new Error('offline'));
    expect(await runBackgroundSync()).toBe(false);
    expect(m.screen).toHaveBeenCalledOnce();
    expect(text()).toBe('Sent screen time. Could not send health; it tries again later.');
    m.screen.mockRejectedValue(new Error('offline'));
    await runBackgroundSync();
    expect(kv.get('screenPending')).toMatchObject({owner:c.origin+'|u'});
  });
  it('stays off when Android refuses to register it',async()=>{
    kv.delete('backgroundSync');m.register.mockRejectedValue(new Error('no'));
    await expect(setBackgroundSync(true)).rejects.toThrow();
    expect(kv.get('backgroundSync')).toBeUndefined();
  });
});
