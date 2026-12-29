import { describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ sdk: vi.fn(), init: vi.fn(), grants: vi.fn(), request: vi.fn(), aggregate: vi.fn(), read: vi.fn() }));
vi.mock('react-native', () => ({ Platform: { OS: 'android' } }));
vi.mock('react-native-health-connect', () => ({ aggregateRecord: mocks.aggregate, readRecords: mocks.read, getGrantedPermissions: mocks.grants, getSdkStatus: mocks.sdk, initialize: mocks.init, requestPermission: mocks.request, SdkAvailabilityStatus: { SDK_AVAILABLE: 3, SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED: 2 } }));
import { observedMetric, readHealthConnectMetrics, requestHealthConnectPermissions } from './healthConnect';

const granted = [{ accessType: 'read', recordType: 'Steps' }, { accessType: 'read', recordType: 'SleepSession' }];
describe('Health Connect privacy and conversions', () => {
  it('does not turn empty aggregates or invalid values into a zero', () => {
    expect(observedMetric('steps', 0, [])).toBeUndefined();
    expect(observedMetric('steps', 0, ['source'])).toBe(0);
    expect(observedMetric('resting_hr', 0, ['source'])).toBeUndefined();
    expect(observedMetric('sleep_minutes', 450 * 60, ['source'])).toBe(450);
    expect(observedMetric('sleep_minutes', 25 * 3600, ['source'])).toBeUndefined();
  });
  it('reads only allowed kinds and does not prompt during sync', async () => {
    mocks.sdk.mockResolvedValue(3); mocks.init.mockResolvedValue(true); mocks.grants.mockResolvedValue(granted);
    mocks.read.mockResolvedValue({ records: [] });
    mocks.aggregate.mockImplementation(async ({ recordType }) => recordType === 'Steps' ? { COUNT_TOTAL: 123, dataOrigins: ['local-secret-provider'] } : { SLEEP_DURATION_TOTAL: 0, dataOrigins: [] });
    const result = await readHealthConnectMetrics(1);
    expect(result.status).toBe('partial');
    expect(result.payload.metrics).toEqual([{ date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), kind: 'steps', value: 123 }]);
    expect(JSON.stringify(result.payload)).not.toContain('local-secret-provider');
    expect(mocks.request).not.toHaveBeenCalled();
    expect(mocks.aggregate).toHaveBeenCalledTimes(2);
  });
  it('stops upload when a permission is revoked during a read', async () => {
    mocks.sdk.mockResolvedValue(3); mocks.init.mockResolvedValue(true); mocks.grants.mockResolvedValueOnce(granted).mockResolvedValueOnce([]);
    const result = await readHealthConnectMetrics(1);
    expect(result.status).toBe('denied');
    expect(result.payload.metrics).toEqual([]);
  });
  it('reports unavailable provider without asking permission', async () => {
    mocks.sdk.mockResolvedValue(2);
    expect(await requestHealthConnectPermissions()).toEqual({ status: 'update_required', granted: [] });
    expect(mocks.request).not.toHaveBeenCalled();
  });
});
