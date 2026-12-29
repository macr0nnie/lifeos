import {NativeModules} from 'react-native';
export type Release={versionCode:number;versionName:string;bytes:number;sha256:string};
type Native={installedVersion:()=>Promise<{code:number;name:string}>;download:(origin:string,code:number,bytes:number,sha:string)=>Promise<boolean>;install:(code:number,bytes:number,sha:string)=>Promise<'permission'|'installer'>};
const bridge=()=>NativeModules.LifeOSAppUpdate as Native|undefined;
export function readRelease(value:unknown):Release|null{
  if(!value||typeof value!=='object')return null;
  const r=value as Partial<Release>;
  if(!Number.isInteger(r.versionCode)||Number(r.versionCode)<1||Number(r.versionCode)>2147483647||!Number.isInteger(r.bytes)||Number(r.bytes)<1||Number(r.bytes)>200*1024*1024||typeof r.versionName!=='string'||!/^\d+\.\d+\.\d+(?:-[A-Za-z0-9.-]+)?$/.test(r.versionName)||typeof r.sha256!=='string'||!/^[a-f0-9]{64}$/.test(r.sha256))return null;
  return {versionCode:r.versionCode!,versionName:r.versionName,bytes:r.bytes!,sha256:r.sha256};
}
export function updateBridge(){return bridge()}
export async function latestRelease(origin:string):Promise<Release|null>{
  const u=new URL(origin);
  if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash||u.pathname!=='/')throw Error('Use the private HTTPS server address');
  const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),12000);
  try{
    const res=await fetch(u.origin+'/android-updates/latest.json',{credentials:'omit',redirect:'error',signal:controller.signal,headers:{Accept:'application/json'}});
    if(res.status===404)return null;
    if(!res.ok)throw Error('Update server could not be reached');
    const data=readRelease(await res.json());if(!data)throw Error('Invalid update metadata');return data;
  }finally{clearTimeout(timer)}
}
