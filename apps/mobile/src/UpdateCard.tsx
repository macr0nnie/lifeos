import React,{useCallback,useEffect,useRef,useState} from 'react';
import {AppState,Pressable,Text,View} from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import {latestRelease,updateBridge,type Release} from './update';
import {getValue,setValue} from './store';
export function UpdateCard({origin,visible}:{origin:string;visible:boolean}){
  const [installed,setInstalled]=useState<{code:number;name:string}|null>(null),[release,setRelease]=useState<Release|null>(null),[ready,setReady]=useState(false),[status,setStatus]=useState('Checking for updates…'),[auto,setAuto]=useState(true),[busy,setBusy]=useState(false);
  const running=useRef(false),last=useRef(0),enabled=useRef(true),mounted=useRef(false),initialized=useRef(false);
  const check=useCallback(async(force=false)=>{
    const native=updateBridge();if(!native||!initialized.current||running.current||(!force&&Date.now()-last.current<15*60_000))return;
    if(AppState.currentState!=='active')return;
    running.current=true;setBusy(true);
    try{
      const current=await native.installedVersion();if(!mounted.current)return;setInstalled(current);
      const next=await latestRelease(origin);if(!mounted.current)return;last.current=Date.now();
      if(!next||next.versionCode<=current.code){setRelease(null);setReady(false);setStatus('You are up to date.');return;}
      setRelease(next);setReady(false);setStatus('Version '+next.versionName+' is available.');
      if(enabled.current||force){setStatus('Downloading verified update…');await native.download(origin,next.versionCode,next.bytes,next.sha256);if(!mounted.current)return;setReady(true);setStatus('Downloaded. Tap Install update when ready.');}
    }catch{if(mounted.current)setStatus('Update check failed. Retry when connected.');}
    finally{running.current=false;if(mounted.current)setBusy(false);}
  },[origin]);
  useEffect(()=>{
    mounted.current=true;initialized.current=false;last.current=0;
    (async()=>{const saved=await getValue<boolean>('autoAppUpdates');if(!mounted.current)return;enabled.current=saved!==false;setAuto(enabled.current);initialized.current=true;void check();})().catch(()=>{initialized.current=true;void check()});
    const state=AppState.addEventListener('change',s=>{if(s==='active')void check()});
    const network=NetInfo.addEventListener(s=>{if(s.isConnected)void check()});
    const timer=setInterval(()=>void check(),15*60_000);
    return()=>{mounted.current=false;initialized.current=false;state.remove();network();clearInterval(timer)};
  },[check]);
  const toggle=async()=>{enabled.current=!enabled.current;setAuto(enabled.current);await setValue('autoAppUpdates',enabled.current);if(enabled.current)void check(true)};
  const install=async()=>{if(!release||!ready||busy)return;try{const result=await updateBridge()?.install(release.versionCode,release.bytes,release.sha256);setStatus(result==='permission'?'Allow installs from LifeOS, return and tap Install update again.':'Approve the Android installer to finish updating.');}catch{setStatus('Install could not start. Check for updates again.');}};
  if(!visible&&!release)return null;
  const button=(label:string,onPress:()=>void,disabled=false)=><Pressable accessibilityRole="button" accessibilityState={{disabled}} onPress={onPress} disabled={disabled} style={{padding:12,borderRadius:9,backgroundColor:'#cba6f7',opacity:disabled ? .5 : 1}}><Text style={{color:'#1e1e2e',fontWeight:'600',textAlign:'center'}}>{label}</Text></Pressable>;
  return <View style={{backgroundColor:'#262638',borderRadius:14,padding:14,gap:10,marginBottom:12}}><Text style={{fontSize:17,fontWeight:'700',color:'#cdd6f4'}}>App updates{installed?' · v'+installed.name:''}</Text><Text accessibilityLiveRegion="polite" style={{color:'#a6adc8'}}>{status}</Text>{visible&&button('Check for updates',()=>void check(true),busy)}{visible&&button('Automatic downloads: '+(auto?'On':'Off'),()=>void toggle(),busy)}{release&&ready&&button('Install update',()=>void install(),busy)}{release&&!ready&&!busy&&button('Download update',()=>void check(true))}<Text style={{color:'#a6adc8'}}>Updates come from your private server and must match the installed signing identity. Android always asks you to approve installation.</Text></View>;
}
