import React from 'react';
import { View, Text } from 'react-native';
import { type HealthMetric } from './healthConnect';
import { showExpanded } from './expandedHealth';

const kinds = ['sleep_deep_minutes','sleep_light_minutes','sleep_rem_minutes','sleep_awake_minutes'] as const;
const names = ['Deep','Light','REM','Awake'];
const colors = ['#89b4fa','#74c7ec','#cba6f7','#fab387'];
const duration = (n:number) => `${Math.floor(n/60)}h ${n%60}m`;
export function LastSleep({metrics}:{metrics:HealthMetric[]}) {
 const date=metrics.filter(m=>kinds.some(k=>k===m.kind)||m.kind==='bedtime_minutes'||m.kind==='wake_minutes').map(m=>m.date).sort().at(-1);
 const find=(kind:HealthMetric['kind'])=>metrics.find(m=>m.date===date&&m.kind===kind)?.value;
 const values=kinds.map(find); const known=values.filter((v):v is number=>v!==undefined);
 const total=known.reduce((a,b)=>a+b,0);
 const stageSleep=values.slice(0,3).filter((v):v is number=>v!==undefined);
 const bed=find('bedtime_minutes'),wake=find('wake_minutes'),daily=find('sleep_minutes');
 return <View style={{gap:8}}><Text style={{fontSize:16,fontWeight:'700',color:'#cdd6f4'}}>Latest sleep session</Text><Text style={{color:'#a6adc8'}}>{date??'No session data'} · wake date</Text>
  <Text style={{color:'#a6adc8'}}>Daily sleep: {daily===undefined?'—':duration(daily)} · Recorded staged sleep: {stageSleep.length?duration(stageSleep.reduce((a,b)=>a+b,0)):'—'}</Text>
  <View accessibilityLabel={names.map((n,i)=>`${n}: ${values[i]===undefined?'No data':duration(values[i]!)}`).join(', ')} accessibilityRole="image" style={{height:14,backgroundColor:'#39374b',borderRadius:6,overflow:'hidden',flexDirection:'row'}}>{total>0&&values.map((v,i)=>v!==undefined&&v>0?<View key={kinds[i]} style={{flex:v,backgroundColor:colors[i]}}/>:null)}</View>
  <View style={{flexDirection:'row',flexWrap:'wrap',gap:10}}>{names.map((n,i)=><Text key={n} style={{color:colors[i],fontSize:12}}>{n}: {values[i]===undefined?'No data':duration(values[i]!)}</Text>)}</View>
  <Text style={{color:'#a6adc8'}}>Bed: {bed===undefined?'—':showExpanded('bedtime_minutes',bed)} · Wake: {wake===undefined?'—':showExpanded('wake_minutes',wake)}</Text>
  <Text style={{color:'#a6adc8',fontSize:12}}>Observed stages only; daily sleep may cover another interval.</Text></View>;
}
