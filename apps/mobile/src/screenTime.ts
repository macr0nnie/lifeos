import { NativeModules, Platform } from 'react-native';
export interface ScreenApp { packageName:string;label:string|null;category:string|null;seconds:number }
export interface ScreenDay {date:string; apps:ScreenApp[]}
export interface ScreenPayload {timeZone:string;observedAt:string;days:ScreenDay[]}
type Bridge={hasPermission():Promise<boolean>;openSettings():Promise<boolean>;readWeek():Promise<ScreenDay[]>;backgroundRestricted():Promise<boolean>};
const bridge=():Bridge|undefined=>Platform.OS==='android'?NativeModules.LifeOSScreenTime:undefined;
export const screenAvailable=()=>!!bridge();
export const screenPermission=async()=>await bridge()?.hasPermission()??false;
/** True when Android's battery setting for LifeOS stops all background work. */
export const backgroundBlocked=async()=>await bridge()?.backgroundRestricted()??false;
export const openScreenSettings=async()=>await bridge()?.openSettings()??false;
export async function observeScreen():Promise<ScreenPayload|null>{
  const b=bridge();if(!b||!(await b.hasPermission()))return null;
  const observedAt=new Date().toISOString();
  const days=await b.readWeek();
  if(!(await b.hasPermission()))return null;
  return {timeZone:Intl.DateTimeFormat().resolvedOptions().timeZone,observedAt,days};
}