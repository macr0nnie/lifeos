const metricKinds = ['sleep_deep_minutes','sleep_light_minutes','sleep_rem_minutes','sleep_awake_minutes','bedtime_minutes','wake_minutes','hrv_ms','respiratory_rate','spo2_percent','skin_temp_delta_centi','exercise_minutes','distance_meters','workout_count'] as const;
export type ExpandedKind = typeof metricKinds[number];
export const expandedKinds = metricKinds;
export const expandedPermissions = {
  sleep_deep_minutes:'SleepSession',sleep_light_minutes:'SleepSession',sleep_rem_minutes:'SleepSession',sleep_awake_minutes:'SleepSession',bedtime_minutes:'SleepSession',wake_minutes:'SleepSession',
  hrv_ms:'HeartRateVariabilityRmssd',respiratory_rate:'RespiratoryRate',spo2_percent:'OxygenSaturation',skin_temp_delta_centi:'SkinTemperature',exercise_minutes:'ExerciseSession',distance_meters:'Distance',workout_count:'ExerciseSession',
} as const;
export type ExpandedRecord = typeof expandedPermissions[ExpandedKind];
type Point = { time: string; value: number; origin?: string };
export interface SleepInput { startTime: string; endTime: string; stages?: {startTime:string;endTime:string;stage:number}[] }
export const dateKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const minute = (d: Date) => d.getHours()*60+d.getMinutes();
const time = (s:string) => Date.parse(s);
const duration = (s:string,e:string) => time(e)-time(s);

// Wake-day for overnight sessions. Pick the longest coherent session, rather than summing duplicate providers.
export function sleepDetails(records: SleepInput[], day: string): Partial<Record<ExpandedKind,number>> {
  const best = records.filter(r => Number.isFinite(duration(r.startTime,r.endTime)) && duration(r.startTime,r.endTime)>0 && duration(r.startTime,r.endTime)<=86_400_000 && dateKey(new Date(r.endTime))===day)
    .sort((a,b)=>duration(b.startTime,b.endTime)-duration(a.startTime,a.endTime) || (b.stages?.length??0)-(a.stages?.length??0) || a.startTime.localeCompare(b.startTime))[0];
  if (!best) return {};
  const out: Partial<Record<ExpandedKind,number>> = {bedtime_minutes:minute(new Date(best.startTime)),wake_minutes:minute(new Date(best.endTime))};
  const stages = [...(best.stages??[])].filter(s=>Number.isFinite(duration(s.startTime,s.endTime)) && duration(s.startTime,s.endTime)>0 && time(s.startTime)>=time(best.startTime) && time(s.endTime)<=time(best.endTime)).sort((a,b)=>time(a.startTime)-time(b.startTime));
  if (stages.some((s,i)=>i>0 && time(s.startTime)<time(stages[i-1]!.endTime))) return out;
  const lengths = new Map<ExpandedKind, number>();
  const kind: Partial<Record<number,ExpandedKind>> = {1:'sleep_awake_minutes',3:'sleep_awake_minutes',4:'sleep_light_minutes',5:'sleep_deep_minutes',6:'sleep_rem_minutes'};
  for(const s of stages){ const key=kind[s.stage]; if(key) lengths.set(key,(lengths.get(key)??0)+duration(s.startTime,s.endTime)); }
  for(const [k,v] of lengths) out[k]=Math.round(v/60000);
  return out;
}

// Keep a single origin for each daily sensor metric, preferring most observations. No raw samples leave the phone.
export function sensorAverage(points: Point[], min:number, max:number): number | undefined {
  const groups = new Map<string,Map<number,number>>();
  for(const p of points){const t=time(p.time);if(!Number.isFinite(t)||!Number.isFinite(p.value)||p.value<min||p.value>max) continue; const origin=p.origin??'';const group=groups.get(origin)??new Map<number,number>();group.set(t,p.value);groups.set(origin,group);}
  const group=[...groups.entries()].sort((a,b)=>b[1].size-a[1].size||a[0].localeCompare(b[0]))[0]?.[1];
  if(!group?.size)return undefined;
  return Math.round([...group.values()].reduce((sum,v)=>sum+v,0)/group.size);
}
export function sessionCount(records:{startTime:string;endTime:string}[]):number|undefined {
 const intervals=records.map(r=>[time(r.startTime),time(r.endTime)] as const).filter(([a,b])=>Number.isFinite(a)&&Number.isFinite(b)&&b>a).sort((a,b)=>a[0]-b[0]);
 if(!intervals.length)return undefined; let count=0,end=-Infinity;for(const [a,b] of intervals){if(a>=end)count++;end=Math.max(end,b);}return count;
}
export const expandedLabels:Record<ExpandedKind,string>={sleep_deep_minutes:'Deep sleep',sleep_light_minutes:'Light sleep',sleep_rem_minutes:'REM sleep',sleep_awake_minutes:'Awake',bedtime_minutes:'Bedtime',wake_minutes:'Wake time',hrv_ms:'HRV (RMSSD)',respiratory_rate:'Respiratory rate',spo2_percent:'Oxygen saturation',skin_temp_delta_centi:'Skin temperature delta',exercise_minutes:'Exercise time',distance_meters:'Distance',workout_count:'Recorded workouts'};
export function showExpanded(kind:ExpandedKind,value:number):string {
 if(kind==='bedtime_minutes'||kind==='wake_minutes')return `${String(Math.floor(value/60)).padStart(2,'0')}:${String(value%60).padStart(2,'0')}`;
 if(kind==='skin_temp_delta_centi')return `${value>0?'+':''}${(value/100).toFixed(2)} °C`;
 if(kind==='distance_meters')return `${(value/1000).toFixed(2)} km`;
 if(kind==='hrv_ms')return `${value} ms`;
 if(kind==='respiratory_rate')return `${value} /min`;
 if(kind==='spo2_percent')return `${value}%`;
 if(kind==='workout_count')return String(value);
 return `${Math.floor(value/60)}h ${value%60}m`;
}
