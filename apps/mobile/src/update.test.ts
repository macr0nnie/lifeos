import {describe,it,expect,vi} from 'vitest';
vi.mock('react-native',()=>({NativeModules:{}}));
import {readRelease} from './update';
describe('release metadata',()=>{
  const valid={versionCode:3,versionName:'0.2.1',bytes:25718080,sha256:'a'.repeat(64)};
  it('validates bounded version, exact byte count and checksum',()=>expect(readRelease(valid)).toEqual(valid));
  it('rejects malformed or excessive metadata',()=>{for(const bad of [{...valid,versionCode:-2},{...valid,bytes:1e10},{...valid,sha256:'bad'},{...valid,versionName:'../x'}])expect(readRelease(bad)).toBeNull()});
});
