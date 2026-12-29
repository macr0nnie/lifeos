import React,{useCallback,useEffect,useRef,useState} from 'react';
import {AppState,Pressable,Text,View} from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import {screenUpload,type Connection} from './api';
import {getValue,setValue} from './store';
import {observeScreen,openScreenSettings,screenAvailable,screenPermission,type ScreenPayload} from './screenTime';

export function ScreenTimeCard({connection,visible}:{connection:Connection;visible:boolean}){
  const [enabled,setEnabled]=useState(false),[status,setStatus]=useState('Not connected'),[reading,setReading]=useState<ScreenPayload|null>(null);
  const allowed=useRef(false),busy=useRef(false),last=useRef(0),generation=useRef(0);
  const ownerKey=connection.origin+'|'+connection.user.id;
  const run=useCallback(async(force=false)=>{
    if(!allowed.current||busy.current||(!force&&Date.now()-last.current<15*60_000))return;
    const epoch=generation.current;busy.current=true;
    const current=()=>allowed.current&&generation.current===epoch;
    try{
      if(!(await screenPermission())){if(current()){await setValue('screenPending',null);setReading(null);setStatus('Usage Access not granted');}return;}
      const data=await observeScreen();
      if(!current()||!data)return;
      const cached=await getValue<{owner:string;payload:ScreenPayload}>('screenPending');
      // Recent fresh observations replace pending days, while older buffered days survive until uploaded.
      if(cached?.owner===ownerKey&&cached.payload.timeZone===data.timeZone){
        const days=new Map(cached.payload.days.map(d=>[d.date,d]));
        for(const d of data.days)days.set(d.date,d);
        data.days=[...days.values()].sort((a,b)=>a.date.localeCompare(b.date)).slice(-7);
        // Older than the newest local observation week cannot be sent under the new observedAt.
        const d0=new Date();d0.setDate(d0.getDate()-6);
        const first=[d0.getFullYear(),String(d0.getMonth()+1).padStart(2,'0'),String(d0.getDate()).padStart(2,'0')].join('-');
        data.days=data.days.filter(d=>d.date>=first);
      }
      if(!current())return;
      if(!data.days.length){setStatus('No observed usage yet');return;}
      await setValue('screenPending',{owner:ownerKey,payload:data});
      if(!current()||!(await screenPermission())||!current())return;
      setReading(data);
      await screenUpload(connection,data);
      if(!current())return;
      await setValue('screenPending',null);
      last.current=Date.now();setStatus('Daily foreground totals synced');
    }catch{if(current())setStatus('Pending; retry when LifeOS is reachable.');}
    finally{busy.current=false;}
  },[connection,ownerKey]);
  useEffect(()=>{
    const epoch=++generation.current;
    (async()=>{const saved=await getValue<string>('screenConsent');if(epoch!==generation.current)return;allowed.current=saved===ownerKey;setEnabled(allowed.current);if(allowed.current)void run(true);})().catch(()=>setStatus('Could not read local settings'));
    const network=NetInfo.addEventListener(s=>{if(s.isConnected&&AppState.currentState==='active')void run();});
    const life=AppState.addEventListener('change',s=>{if(s==='active')void run(true);});
    const timer=setInterval(()=>{if(AppState.currentState==='active')void run();},30_000);
    return()=>{generation.current++;allowed.current=false;network();life.remove();clearInterval(timer);};
  },[run,ownerKey]);
  const enable=async()=>{try{if(!screenAvailable()){setStatus('Screen-time module unavailable in this build');return;}
    await setValue('screenConsent',ownerKey);allowed.current=true;setEnabled(true);
    if(await screenPermission())void run(true);else{setStatus('Allow LifeOS in Android Usage Access then return');await openScreenSettings();}
  }catch{setStatus('Could not open Usage Access');}};
  const pause=async()=>{allowed.current=false;generation.current++;setEnabled(false);setReading(null);setStatus('Paused; no further uploads');
    await setValue('screenConsent',null);await setValue('screenPending',null);};
  if(!visible)return null;
  const button=(label:string,action:()=>void)=><Pressable accessibilityRole="button" onPress={action} style={{padding:10,borderColor:'#cba6f7',borderWidth:1,borderRadius:10}}><Text style={{color:'#cba6f7',fontWeight:'700'}}>{label}</Text></Pressable>;
  const recent=reading?.days.at(-1);
  return <View style={{padding:16,gap:12,backgroundColor:'#29283d',borderRadius:16}}>
    <Text style={{fontSize:17,color:'#cdd6f4',fontWeight:'700'}}>Android screen time</Text>
    <Text style={{color:'#a6adc8'}}>Optional: shares daily foreground seconds, app names/package IDs and available categories with your private LifeOS server. No messages, browsing history, screenshots or activity event times are sent. Usage Access can be revoked in Android Settings.</Text>
    <Text accessibilityLiveRegion="polite" style={{color:'#cdd6f4'}}>{status}</Text>
    {recent&&<Text style={{color:'#cdd6f4'}}>{recent.date}: {Math.round(recent.apps.reduce((n,a)=>n+a.seconds,0)/60)} min observed</Text>}
    {enabled?<>{button('Sync screen time now',()=>void run(true))}{button('Review Android Usage Access',()=>void openScreenSettings())}{button('Pause and discard pending screen-time data',()=>void pause())}</>:button('Allow screen-time import',()=>void enable())}
  </View>;
}