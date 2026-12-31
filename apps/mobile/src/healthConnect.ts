import { Platform } from 'react-native';
import { aggregateRecord, readRecords, type RecordType, type RecordResult, getFeatureStatus, FeatureStatus, HealthConnectFeature, getGrantedPermissions, getSdkStatus, initialize, requestPermission, SdkAvailabilityStatus } from 'react-native-health-connect';

import { expandedKinds, expandedPermissions, type ExpandedKind, type ExpandedRecord, sleepDetails, sensorAverage, sessionCount } from './expandedHealth';

const permissions = [
  { accessType: 'read', recordType: 'Steps' },
  { accessType: 'read', recordType: 'SleepSession' },
  { accessType: 'read', recordType: 'RestingHeartRate' },
  ...([...new Set(Object.values(expandedPermissions))].filter(r=>r!=='SleepSession') as ExpandedRecord[]).map(recordType=>({accessType:'read' as const,recordType})),
] as const;
type RecordName = typeof permissions[number]['recordType'];
export type HealthKind = 'steps' | 'sleep_minutes' | 'resting_hr' | ExpandedKind;
type BasicKind = Exclude<HealthKind, ExpandedKind>;
export interface HealthMetric { date: string; kind: HealthKind; value: number }
export interface HealthPayload { timeZone: string; metrics: HealthMetric[] }
export type HealthStatus = 'ready' | 'partial' | 'denied' | 'unavailable' | 'update_required' | 'error';
export interface HealthPermissionResult { status: HealthStatus; granted: RecordName[] }
export interface HealthReadResult extends HealthPermissionResult { payload: HealthPayload; failed: HealthKind[] }

async function readyStatus(): Promise<HealthStatus> {
  if (Platform.OS !== 'android') return 'unavailable';
  const status = await getSdkStatus();
  if (status === SdkAvailabilityStatus.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED) return 'update_required';
  if (status !== SdkAvailabilityStatus.SDK_AVAILABLE) return 'unavailable';
  return await initialize() ? 'ready' : 'unavailable';
}
async function grantedRecords(): Promise<RecordName[]> {
  const granted = await getGrantedPermissions();
  return permissions.filter((p) => granted.some((g) => 'accessType' in g && g.accessType === p.accessType && g.recordType === p.recordType)).map((p) => p.recordType);
}
const permissionStatus = (granted: RecordName[]): HealthStatus => granted.length === permissions.length ? 'ready' : granted.length ? 'partial' : 'denied';

/** Call only when the owner taps the explicit Health Connect permission button. */
export async function requestHealthConnectPermissions(): Promise<HealthPermissionResult> {
  try {
    const status = await readyStatus();
    if (status !== 'ready') return { status, granted: [] };
    let supportsSkin = false;
    try { supportsSkin = await getFeatureStatus(HealthConnectFeature.SKIN_TEMPERATURE) === FeatureStatus.AVAILABLE; } catch { /* optional feature */ }
    await requestPermission(permissions.filter(p => p.recordType !== 'SkinTemperature' || supportsSkin).map((p) => ({ ...p })));
    const granted = await grantedRecords();
    return { status: permissionStatus(granted), granted };
  } catch {
    return { status: 'error', granted: [] };
  }
}

const backgroundPermission = { accessType: 'read', recordType: 'BackgroundAccessPermission' } as const;
export type BackgroundHealth = 'allowed' | 'denied' | 'unavailable';

export async function backgroundHealthAccess(): Promise<BackgroundHealth> {
  try {
    if (await readyStatus() !== 'ready' || await getFeatureStatus(HealthConnectFeature.READ_HEALTH_DATA_IN_BACKGROUND) !== FeatureStatus.AVAILABLE) return 'unavailable';
    return (await getGrantedPermissions()).some(g => g.recordType === backgroundPermission.recordType) ? 'allowed' : 'denied';
  } catch { return 'unavailable'; }
}
/** Call only when the owner turns background sync on or taps the button for it. */
export async function requestBackgroundHealth(): Promise<BackgroundHealth> {
  if (await backgroundHealthAccess() === 'denied') await requestPermission([backgroundPermission]);
  return backgroundHealthAccess();
}

const localDate = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Health Connect aggregates overlapping sources; empty aggregates have no dataOrigins and must not overwrite real data. */
export function observedMetric(kind: BasicKind, amount: number, origins: readonly string[]): number | undefined {
  if (!origins.length || !Number.isFinite(amount) || amount < 0) return undefined;
  const value = Math.round(kind === 'sleep_minutes' ? amount / 60 : amount);
  const max = { steps: 200_000, sleep_minutes: 1440, resting_hr: 250 }[kind];
  return value <= max && (kind !== 'resting_hr' || value > 0) ? value : undefined;
}

async function records<T extends RecordType>(recordType:T,start:Date,end:Date):Promise<RecordResult<T>[]> {
  const out:RecordResult<T>[]=[];
  let pageToken:string|undefined;
  for(let page=0;page<20;page++){
    const response=await readRecords(recordType,{timeRangeFilter:{operator:'between',startTime:start.toISOString(),endTime:end.toISOString()},pageSize:1000,pageToken});
    out.push(...response.records); if(!response.pageToken)return out; pageToken=response.pageToken;
  }
  throw new Error('Health Connect record limit exceeded');
}

/** In the background this needs `backgroundHealthAccess`. Does not prompt or read ungranted kinds. Upload only payload, not origins or failed details. */
export async function readHealthConnectMetrics(days = 7): Promise<HealthReadResult> {
  const payload: HealthPayload = { timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, metrics: [] };
  const failures = new Set<HealthKind>();
  try {
    const status = await readyStatus();
    if (status !== 'ready') return { status, granted: [], payload, failed: [] };
    const granted = await grantedRecords();
    if (!granted.length) return { status: 'denied', granted, payload, failed: [] };
    const now = new Date();
    const count = Number.isFinite(days) ? Math.max(1, Math.min(30, Math.floor(days))) : 7;
    for (let ago = count - 1; ago >= 0; ago--) {
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ago);
      const next = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1);
      const end = new Date(Math.min(next.getTime(), now.getTime()));
      if (end <= start) continue;
      const date = localDate(start);
      const timeRangeFilter = { operator: 'between' as const, startTime: start.toISOString(), endTime: end.toISOString() };
      const collect = (kind: BasicKind, value: number, origins: string[]) => {
        const observed = observedMetric(kind, value, origins);
        if (observed !== undefined) payload.metrics.push({ date, kind, value: observed });
      };
      if (granted.includes('Steps')) try {
        const r = await aggregateRecord({ recordType: 'Steps', timeRangeFilter }); collect('steps', r.COUNT_TOTAL, r.dataOrigins);
      } catch { failures.add('steps'); }
      if (granted.includes('SleepSession')) try {
        const r = await aggregateRecord({ recordType: 'SleepSession', timeRangeFilter }); collect('sleep_minutes', r.SLEEP_DURATION_TOTAL, r.dataOrigins);
      } catch { failures.add('sleep_minutes'); }
      if (granted.includes('RestingHeartRate')) try {
        const r = await aggregateRecord({ recordType: 'RestingHeartRate', timeRangeFilter }); collect('resting_hr', r.BPM_AVG, r.dataOrigins);
      } catch { failures.add('resting_hr'); }
      const expanded = (kind: ExpandedKind, value: number|undefined) => { if(value!==undefined && Number.isFinite(value)) payload.metrics.push({date,kind,value}); };
      const attempt = async (record: ExpandedRecord, work:()=>Promise<void>) => {
        if(!granted.includes(record))return;
        try { await work(); } catch { expandedKinds.filter(k=>expandedPermissions[k]===record).forEach(k=>failures.add(k)); }
      };
      await attempt('SleepSession',async()=>{
        const previous = new Date(start.getFullYear(),start.getMonth(),start.getDate()-1);
        const detail = sleepDetails(await records('SleepSession',previous,end),date);
        for(const key of Object.keys(detail) as ExpandedKind[]) expanded(key,detail[key]);
      });
      await attempt('HeartRateVariabilityRmssd',async()=>expanded('hrv_ms',sensorAverage((await records('HeartRateVariabilityRmssd',start,end)).map(r=>({time:r.time,value:r.heartRateVariabilityMillis,origin:r.metadata?.dataOrigin})),1,1000)));
      await attempt('RespiratoryRate',async()=>expanded('respiratory_rate',sensorAverage((await records('RespiratoryRate',start,end)).map(r=>({time:r.time,value:r.rate,origin:r.metadata?.dataOrigin})),1,100)));
      await attempt('OxygenSaturation',async()=>expanded('spo2_percent',sensorAverage((await records('OxygenSaturation',start,end)).map(r=>({time:r.time,value:r.percentage,origin:r.metadata?.dataOrigin})),1,100)));
      await attempt('SkinTemperature',async()=>expanded('skin_temp_delta_centi',sensorAverage((await records('SkinTemperature',start,end)).flatMap(r=>r.deltas.filter(d=>Date.parse(d.time)>=start.getTime() && Date.parse(d.time)<end.getTime()).map(d=>({time:d.time,value:d.delta.inCelsius*100,origin:r.metadata?.dataOrigin}))),-3000,3000)));
      await attempt('ExerciseSession',async()=> {
        const r=await aggregateRecord({recordType:'ExerciseSession',timeRangeFilter});
        const minutes=Math.round(r.EXERCISE_DURATION_TOTAL.inSeconds/60);
        if(r.dataOrigins.length && minutes>=0 && minutes<=1440) expanded('exercise_minutes',minutes);
        const sessions=await records('ExerciseSession',start,end);
        expanded('workout_count',sessionCount(sessions.filter(r=>Date.parse(r.startTime)>=start.getTime() && Date.parse(r.startTime)<end.getTime())));
      });
      await attempt('Distance',async()=>{const r=await aggregateRecord({recordType:'Distance',timeRangeFilter});const meters=Math.round(r.DISTANCE.inMeters); if(r.dataOrigins.length && meters>=0 && meters<=200000) expanded('distance_meters',meters);});
    }
    // If a permission is revoked mid-read, do not upload previously collected values of that kind.
    const stillGranted = await grantedRecords();
    const permitted: Record<HealthKind, RecordName> = { steps: 'Steps', sleep_minutes: 'SleepSession', resting_hr: 'RestingHeartRate', ...expandedPermissions };
    payload.metrics = payload.metrics.filter((m) => stillGranted.includes(permitted[m.kind]) && !failures.has(m.kind));
    return { status: failures.size ? 'partial' : permissionStatus(stillGranted), granted: stillGranted, payload, failed: [...failures] };
  } catch {
    payload.metrics = [];
    return { status: 'error', granted: [], payload, failed: [...failures] };
  }
}
