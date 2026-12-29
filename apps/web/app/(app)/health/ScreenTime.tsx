'use client';
import {useCallback,useEffect,useState} from 'react';
import {api} from '@/lib/client-api';
import {addDays,formatDuration} from '@lifeos/shared';

type Entry={packageName:string;label:string|null;category:string|null;seconds:number};
type Day={date:string;observedAt:string;totalSeconds:number;apps:Entry[]};
type Total={date:string;value:number;source:'typed'|'phone'|'google'};
type Data={days:Day[];totals:Total[]};
export function ScreenTime({today,refreshKey}:{today:string;refreshKey:unknown}){
  const [data,setData]=useState<Data|null>(null),[selected,setSelected]=useState(today),[error,setError]=useState('');
  const refresh=useCallback(()=>api<Data>('/screen-time?today='+today).then(setData,e=>setError(e.message)),[today]);
  useEffect(()=>{void refresh();},[refresh,refreshKey]);
  if(!data)return <section className="card"><h2>Android screen time</h2><span className="sub">{error||'Loading...'}</span></section>;
  const dates=Array.from({length:7},(_,i)=>addDays(today,i-6));
  const day=data.days.find(d=>d.date===selected);
  const minutes=(d:string)=>data.totals.find(x=>x.date===d)?.value;
  const max=Math.max(1,...dates.map(d=>minutes(d)??0));
  const categories=new Map<string,number>();
  day?.apps.forEach(a=>{const name=a.category??'Unknown';categories.set(name,(categories.get(name)??0)+a.seconds);});
  return <section className="card" aria-labelledby="screen-title">
    <h2 id="screen-title">Android screen time</h2>
    <p className="sub">Seven days of observed foreground app use. Missing days remain unknown; manual totals win. Device history and split-screen behavior may affect coverage.</p>
    <div className="w-row" style={{flexWrap:'wrap',alignItems:'flex-end'}}>
      {dates.map(d=>{const v=minutes(d), source=data.totals.find(x=>x.date===d)?.source;return <button key={d} className="btn" aria-pressed={selected===d} style={{display:'grid',gap:5,minWidth:72,flex:1}} onClick={()=>setSelected(d)}>
        <span style={{height:38,display:'flex',alignItems:'end',justifyContent:'center'}}><span aria-hidden style={{height:v==null?0:Math.max(3,v/max*38),width:16,background:'var(--mauve)',borderRadius:3}}/></span>
        <b>{v==null?'—':formatDuration(v)}</b><small>{d.slice(5)}</small><small>{source==='typed'?'Manual':source==='phone'?'Synced':source??'Unknown'}</small>
      </button>;})}
    </div>
    <h3>{selected} app usage</h3>
    {!day?<p className="sub">No Android app breakdown for this date.</p>:<>
      <p className="sub">Observed {formatDuration(Math.round(day.totalSeconds/60))} total · last read {new Date(day.observedAt).toLocaleString()}</p>
      <div className="pills">{[...categories].sort((a,b)=>b[1]-a[1]).map(([label,sec])=><span className="pill" key={label}>{label}: {formatDuration(Math.round(sec/60))}</span>)}</div>
      {[...day.apps].sort((a,b)=>b.seconds-a.seconds).map(a=><div className="w-row" key={a.packageName}><span>{a.label??a.packageName}</span><span style={{flex:1}}/><b>{formatDuration(Math.round(a.seconds/60))}</b></div>)}
    </>}
    <div className="w-row"><button className="btn" onClick={()=>void refresh()}>Refresh</button><button className="btn" onClick={async()=>{if(!confirm('Delete synced Android screen-time history? Manual totals stay. Pause screen-time in your Android app first to prevent re-import.'))return;try{await api('/screen-time',{method:'DELETE'});await refresh();}catch(e){setError(e instanceof Error?e.message:'Delete failed');}}}>Delete synced history</button></div>
    {error&&<p role="alert">{error}</p>}
  </section>;
}