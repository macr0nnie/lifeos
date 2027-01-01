import {screenUpload,type Connection} from './api';
import {getValue,setValue} from './store';
import {observeScreen,screenPermission,type ScreenPayload} from './screenTime';

export const screenOwner=(c:Connection)=>c.origin+'|'+c.user.id;

/** Reads, buffers and uploads the last week. `current` is asked again after every wait, so pausing stops it midway. */
export async function syncScreen(c:Connection,current:()=>boolean|Promise<boolean>,onRead?:(data:ScreenPayload)=>void):Promise<'sent'|'empty'|'denied'|'stopped'>{
  const owner=screenOwner(c);
  if(!(await screenPermission())){if(!(await current()))return 'stopped';await setValue('screenPending',null);return 'denied';}
  const data=await observeScreen();
  if(!(await current())||!data)return 'stopped';
  const cached=await getValue<{owner:string;payload:ScreenPayload}>('screenPending');
  // Recent fresh observations replace pending days, while older buffered days survive until uploaded.
  if(cached?.owner===owner&&cached.payload.timeZone===data.timeZone){
    const days=new Map(cached.payload.days.map(d=>[d.date,d]));
    for(const d of data.days)days.set(d.date,d);
    data.days=[...days.values()].sort((a,b)=>a.date.localeCompare(b.date)).slice(-7);
    // Older than the newest local observation week cannot be sent under the new observedAt.
    const d0=new Date();d0.setDate(d0.getDate()-6);
    const first=[d0.getFullYear(),String(d0.getMonth()+1).padStart(2,'0'),String(d0.getDate()).padStart(2,'0')].join('-');
    data.days=data.days.filter(d=>d.date>=first);
  }
  if(!(await current()))return 'stopped';
  if(!data.days.length)return 'empty';
  await setValue('screenPending',{owner,payload:data});
  if(!(await current())||!(await screenPermission())||!(await current()))return 'stopped';
  onRead?.(data);
  await screenUpload(c,data);
  if(!(await current()))return 'stopped';
  await setValue('screenPending',null);
  return 'sent';
}
