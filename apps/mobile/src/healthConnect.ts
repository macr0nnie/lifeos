import { Platform } from 'react-native';
import { aggregateRecord, getGrantedPermissions, getSdkStatus, initialize, requestPermission, SdkAvailabilityStatus } from 'react-native-health-connect';

const permissions = [
  { accessType: 'read', recordType: 'Steps' },
  { accessType: 'read', recordType: 'SleepSession' },
  { accessType: 'read', recordType: 'RestingHeartRate' },
] as const;
type RecordName = typeof permissions[number]['recordType'];
export type HealthKind = 'steps' | 'sleep_minutes' | 'resting_hr';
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
    await requestPermission(permissions.map((p) => ({ ...p })));
    const granted = await grantedRecords();
    return { status: permissionStatus(granted), granted };
  } catch {
    return { status: 'error', granted: [] };
  }
}

const localDate = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Health Connect aggregates overlapping sources; empty aggregates have no dataOrigins and must not overwrite real data. */
export function observedMetric(kind: HealthKind, amount: number, origins: readonly string[]): number | undefined {
  if (!origins.length || !Number.isFinite(amount) || amount < 0) return undefined;
  const value = Math.round(kind === 'sleep_minutes' ? amount / 60 : amount);
  const max = { steps: 200_000, sleep_minutes: 1440, resting_hr: 250 }[kind];
  return value <= max && (kind !== 'resting_hr' || value > 0) ? value : undefined;
}

/** Foreground reads only. Does not prompt or read ungranted kinds. Upload only payload, not origins or failed details. */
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
      const collect = (kind: HealthKind, value: number, origins: string[]) => {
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
    }
    // If a permission is revoked mid-read, do not upload previously collected values of that kind.
    const stillGranted = await grantedRecords();
    const permitted: Record<HealthKind, RecordName> = { steps: 'Steps', sleep_minutes: 'SleepSession', resting_hr: 'RestingHeartRate' };
    payload.metrics = payload.metrics.filter((m) => stillGranted.includes(permitted[m.kind]) && !failures.has(m.kind));
    return { status: failures.size ? 'partial' : permissionStatus(stillGranted), granted: stillGranted, payload, failed: [...failures] };
  } catch {
    payload.metrics = [];
    return { status: 'error', granted: [], payload, failed: [...failures] };
  }
}
