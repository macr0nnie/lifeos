import React,{useCallback,useEffect,useState} from 'react';
import {AppState,Linking,Pressable,Switch,Text,View} from 'react-native';
import {setBackgroundSync,type BackgroundRun} from './backgroundSync';
import {backgroundHealthAccess,requestBackgroundHealth,type BackgroundHealth} from './healthConnect';
import {backgroundBlocked} from './screenTime';
import {getValue} from './store';

export function BackgroundSyncCard({healthOn,visible}:{healthOn:boolean;visible:boolean}){
  const [on,setOn]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const [blocked,setBlocked]=useState(false),[health,setHealth]=useState<BackgroundHealth>('allowed'),[last,setLast]=useState<BackgroundRun|null>(null);
  const refresh=useCallback(async()=>{
    const [saved,run,stopped,access]=await Promise.all([getValue<boolean>('backgroundSync'),getValue<BackgroundRun>('backgroundRun'),backgroundBlocked(),backgroundHealthAccess()]);
    setOn(!!saved);setLast(run);setBlocked(stopped);setHealth(access);
  },[]);
  useEffect(()=>{
    if(!visible)return;
    const load=()=>void refresh().catch(()=>setError('Could not read the background sync setting.'));
    load();
    const life=AppState.addEventListener('change',s=>{if(s==='active')load();});
    return()=>life.remove();
  },[visible,refresh]);
  const change=async(next:boolean)=>{
    setBusy(true);setError('');
    try{if(next&&healthOn)await requestBackgroundHealth();await setBackgroundSync(next);await refresh();}
    catch{setError('Could not change background sync. Try again.');}
    finally{setBusy(false);}
  };
  const allowHealth=async()=>{try{setHealth(await requestBackgroundHealth());}catch{setError('Could not open Health Connect.');}};
  if(!visible)return null;
  const hint={fontSize:13,lineHeight:19,color:'#a6adc8'},warning={fontSize:14,lineHeight:20,color:'#f9e2af'};
  const button=(label:string,action:()=>void)=><Pressable accessibilityRole="button" onPress={action} style={{padding:10,borderColor:'#cba6f7',borderWidth:1,borderRadius:10}}><Text style={{color:'#cba6f7',fontWeight:'700'}}>{label}</Text></Pressable>;
  return <View style={{padding:16,gap:12,backgroundColor:'#29283d',borderRadius:16}}>
    <View style={{flexDirection:'row',alignItems:'center',gap:12}}>
      <Text style={{flex:1,fontSize:17,color:'#cdd6f4',fontWeight:'700'}}>Background sync</Text>
      <Switch accessibilityLabel="Background sync" value={on} disabled={busy} onValueChange={v=>void change(v)} trackColor={{true:'#cba6f7',false:'#45445a'}} thumbColor="#cdd6f4"/>
    </View>
    <Text style={hint}>{on?'About once an hour, sends the health totals and screen time you allowed here, without opening LifeOS. Android picks the exact time, and Tailscale and your server need to be on.':'Off. LifeOS still syncs whenever you open it.'}</Text>
    {on&&blocked&&<><Text accessibilityLiveRegion="polite" style={warning}>Android is blocking background work for LifeOS, so it only syncs while open. Allow background usage under Battery in the app’s settings.</Text>{button('Open Android settings',()=>void Linking.openSettings())}</>}
    {on&&healthOn&&health==='denied'&&<><Text style={warning}>Health Connect does not let LifeOS read in the background yet, so health totals only sync while it is open.</Text>{button('Allow background health reading',()=>void allowHealth())}</>}
    {on&&healthOn&&health==='unavailable'&&<Text style={warning}>This phone’s Health Connect can’t be read in the background, so health totals only sync while LifeOS is open.</Text>}
    {on&&<Text style={hint}>{last?`Last background sync: ${new Date(last.at).toLocaleString([],{weekday:'short',hour:'2-digit',minute:'2-digit'})}. ${last.text}`:'No background sync yet.'}</Text>}
    {!!error&&<Text accessibilityLiveRegion="polite" style={{color:'#f38ba8'}}>{error}</Text>}
  </View>;
}
