import request from 'supertest';
import {describe,expect,it} from 'vitest';
import {useApp,signedInUser,ORIGIN} from './helpers';
const t=useApp();
const date=new Date().toISOString().slice(0,10),path='/api/v1/mobile/screen-time';
const entry=(seconds:number)=>({packageName:'test.example.app',label:'Example',category:'productivity',seconds});
const data=(at:string,seconds:number)=>({timeZone:'UTC',observedAt:at,days:[{date,apps:[entry(seconds)]}]});
async function pair(cookie:string){
  const a=request(t.app.getHttpServer());
  const {body:c}=await a.post('/api/v1/mobile/pair-code').set('Cookie',cookie).set('Origin',ORIGIN).expect(200);
  const {body:e}=await a.post('/api/v1/mobile/pair-exchange').send({code:c.code}).expect(200);
  return 'Bearer '+e.token;
}
describe('screen-time aggregates',()=>{
  it('native token required and manual totals remain authoritative across retries and stale observations',async()=>{
    const {cookie}=await signedInUser(),other=await signedInUser('Other'),a=request(t.app.getHttpServer());
    const bearer=await pair(cookie),at=new Date().toISOString();
    await a.put(path).set('Origin',ORIGIN).send(data(at,120)).expect(401);
    await a.put(path).set('Cookie',cookie).set('Origin',ORIGIN).send(data(at,120)).expect(401);
    await a.put(path).set('Authorization',bearer).set('Origin',ORIGIN).send(data(at,120)).expect(401);
    const put=(body:unknown)=>a.put(path).set('Authorization',bearer).send(body);
    await put(data(at,120)).expect(200,{applied:[date]});
    await put(data(at,900)).expect(200,{applied:[]});
    const newer=new Date(Date.parse(at)+1000).toISOString();
    await put(data(newer,180)).expect(200,{applied:[date]});
    await a.put('/api/v1/health-data/metrics/'+date+'/screen_minutes').set('Cookie',cookie).set('Origin',ORIGIN).send({value:7}).expect(200);
    await put(data(new Date(Date.parse(at)+2000).toISOString(),240)).expect(200,{applied:[date]});
    await put(data(at,10)).expect(200,{applied:[]});
    const get=()=>a.get('/api/v1/screen-time').query({today:date}).set('Cookie',cookie);
    const result=(await get().expect(200)).body;
    expect(result.days).toHaveLength(1);expect(result.days[0].totalSeconds).toBe(240);
    expect(result.totals).toEqual([{date,value:7,source:'typed'}]);
    expect((await a.get('/api/v1/screen-time').query({today:date}).set('Cookie',other.cookie).expect(200)).body).toEqual({days:[],totals:[]});
    await a.delete('/api/v1/screen-time').set('Cookie',cookie).set('Origin',ORIGIN).expect(200);
    expect((await get().expect(200)).body).toEqual({days:[],totals:[{date,value:7,source:'typed'}]});
  });
  it('rejects fabricated details, duplicate packages and out-of-range dates',async()=>{
    const {cookie}=await signedInUser(),a=request(t.app.getHttpServer()),bearer=await pair(cookie);
    const at=new Date().toISOString(),sample=data(at,120);
    const send=(body:unknown)=>a.put(path).set('Authorization',bearer).send(body);
    await send({...sample,userId:'other'}).expect(400);
    await send({...sample,days:[{date,apps:[entry(120),entry(20)]}]}).expect(400);
    await send({...sample,days:[{date,apps:[{...entry(120),events:['content']}]}]}).expect(400);
    await send({...sample,days:[{date:'2099-01-01',apps:[entry(120)]}]}).expect(400);
  });
});