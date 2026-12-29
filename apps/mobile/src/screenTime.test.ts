import {beforeEach,describe,expect,it,vi} from 'vitest';
const native=vi.hoisted(()=>({hasPermission:vi.fn(),openSettings:vi.fn(),readWeek:vi.fn()}));
vi.mock('react-native',()=>({Platform:{OS:'android'},NativeModules:{LifeOSScreenTime:native}}));
import {observeScreen,screenPermission,openScreenSettings} from './screenTime';
describe('native screen-time read',()=>{
  beforeEach(()=>vi.resetAllMocks());
  it('does not read if permission is declined',async()=>{
    native.hasPermission.mockResolvedValue(false);
    expect(await observeScreen()).toBeNull();expect(native.readWeek).not.toHaveBeenCalled();
  });
  it('does not return captured data after revocation',async()=>{
    native.hasPermission.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    native.readWeek.mockResolvedValue([{date:'2026-12-28',apps:[{packageName:'test.app',seconds:42}]}]);
    expect(await observeScreen()).toBeNull();
  });
  it('returns observed aggregates only, leaves empty history unknown and opens system settings explicitly',async()=>{
    native.hasPermission.mockResolvedValue(true);native.readWeek.mockResolvedValue([]);native.openSettings.mockResolvedValue(true);
    expect(await screenPermission()).toBe(true);
    expect((await observeScreen())?.days).toEqual([]);
    expect(await openScreenSettings()).toBe(true);
  });
});