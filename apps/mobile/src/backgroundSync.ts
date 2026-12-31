import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';
import {healthUpload} from './api';
import {backgroundHealthAccess,readHealthConnectMetrics} from './healthConnect';
import {screenOwner,syncScreen} from './screenSync';
import {getConnection,getValue,setValue} from './store';

const TASK='lifeos-background-sync';
const EVERY_MINUTES=60;
export interface BackgroundRun {at:number;text:string}

/** Sends what the owner already allowed. Returns false when something could not be sent. */
export async function runBackgroundSync():Promise<boolean>{
  const c=await getConnection();
  const on=async()=>!!(await getValue<boolean>('backgroundSync'));
  if(!c||!(await on()))return true;
  const healthAllowed=async()=>await on()&&!!(await getValue<boolean>('healthConsent'));
  const screenAllowed=async()=>await on()&&await getValue<string>('screenConsent')===screenOwner(c);
  const sent:string[]=[],failed:string[]=[];
  try{
    if(await healthAllowed()&&await backgroundHealthAccess()==='allowed'){
      const {payload,status,failed:unread}=await readHealthConnectMetrics(7);
      if(status==='error'||(unread.length&&!payload.metrics.length))throw new Error('Health Connect could not be read');
      if(payload.metrics.length&&await healthAllowed()){
        await healthUpload(c,payload);
        if(await healthAllowed())await setValue('healthSummary',{at:Date.now(),metrics:payload.metrics,status:'Synced'});
        sent.push('health');
      }
    }
  }catch{failed.push('health');}
  try{if(await screenAllowed()&&await syncScreen(c,screenAllowed)==='sent')sent.push('screen time');}
  catch{failed.push('screen time');}
  const text=[sent.length&&`Sent ${sent.join(' and ')}.`,failed.length&&`Could not send ${failed.join(' and ')}; it tries again later.`].filter(Boolean).join(' ')||'Nothing to send.';
  if(await on())await setValue('backgroundRun',{at:Date.now(),text} satisfies BackgroundRun);
  return !failed.length;
}

// Android can start the app without its screens, so index.ts loads this file before App.
TaskManager.defineTask(TASK,async()=>{
  try{return await runBackgroundSync()?BackgroundTask.BackgroundTaskResult.Success:BackgroundTask.BackgroundTaskResult.Failed;}
  catch{return BackgroundTask.BackgroundTaskResult.Failed;}
});

export async function setBackgroundSync(on:boolean){
  if(on){
    await BackgroundTask.registerTaskAsync(TASK,{minimumInterval:EVERY_MINUTES});
    await setValue('backgroundSync',true);
  }else{
    await setValue('backgroundSync',false);
    await BackgroundTask.unregisterTaskAsync(TASK);
  }
}
