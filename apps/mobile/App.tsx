import { UpdateCard } from './src/UpdateCard';
import { LastSleep } from './src/LastSleep';
import { expandedKinds, expandedLabels, showExpanded } from './src/expandedHealth';
import React, {useCallback,useEffect,useRef,useState} from 'react';
import {ActivityIndicator,Alert,AppState,KeyboardAvoidingView,Platform,Pressable,ScrollView,StatusBar,StyleSheet,Text,TextInput,View,Linking} from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { BackgroundSyncCard } from './src/BackgroundSyncCard';
import { setBackgroundSync } from './src/backgroundSync';
import { ScreenTimeCard } from './src/ScreenTimeCard';
import * as Crypto from 'expo-crypto';
import {exchange,healthUpload,revoke,type Connection} from './src/api';
import {clearLocal,discard,enqueue,getConnection,getOps,getSnapshot,getValue,setConnection,setValue} from './src/store';
import {sync,type SyncState} from './src/sync';
import {habitDay,makeDayChange,project,today,type Command,type Habit,type Op,type Snapshot} from './src/model';
import {PagesView,type Pages} from './src/PagesView';
import {planReminders} from './src/reminders';
import {allowReminders,scheduleReminders} from './src/notify';
import {readHealthConnectMetrics,requestHealthConnectPermissions,type HealthMetric} from './src/healthConnect';

// Also in apps/web Account.tsx.
const SUPPORT_URL='https://ko-fi.com/macronnie';
const bg='#1e1e2e', panel='#29283d', text='#cdd6f4', muted='#a6adc8', accent='#cba6f7', green='#a6e3a1', red='#f38ba8';
type Tab='Pages'|'Tasks'|'Habits'|'Health'|'Settings';
const message=(e:unknown)=>e instanceof Error?e.message:'Something went wrong';
function Button({label,onPress,secondary=false,disabled=false}:{label:string;onPress:()=>void;secondary?:boolean;disabled?:boolean}){
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[styles.button,secondary&&styles.secondary,disabled&&{opacity:.45}]}><Text style={[styles.buttonText,secondary&&{color:text}]}>{label}</Text></Pressable>;
}
function Card({children}:{children:React.ReactNode}){return <View style={styles.card}>{children}</View>;}
function SectionTitle({title,detail}:{title:string;detail?:string}){return <View style={{gap:4,marginBottom:9}}><Text style={styles.heading}>{title}</Text>{detail&&<Text style={styles.hint}>{detail}</Text>}</View>;}

export default function App(){
  const [conn,setConn]=useState<Connection|null>(null),[base,setBase]=useState<Snapshot|null>(null),[ops,setOps]=useState<Op[]>([]);
  const [ready,setReady]=useState(false),[syncState,setSyncState]=useState<SyncState>('offline'),[syncing,setSyncing]=useState(false);
  const [tab,setTab]=useState<Tab>('Pages'),[origin,setOrigin]=useState(''),[code,setCode]=useState(''),[pairing,setPairing]=useState(false),[reconnect,setReconnect]=useState(false),[title,setTitle]=useState(''),[error,setError]=useState('');
  const [healthOn,setHealthOn]=useState(false),[healthBusy,setHealthBusy]=useState(false),[healthStatus,setHealthStatus]=useState('Not connected'),[metrics,setMetrics]=useState<HealthMetric[]>([]);
  const [remindersOn,setRemindersOn]=useState(false);
  const pages=useRef<Pages>(null),pagesState=useRef<'loading'|'ready'|'failed'>('loading');
  const syncLock=useRef(false),writeLock=useRef(false),healthLock=useRef(false),healthTimer=useRef(0),session=useRef<Connection|null>(null),healthConsent=useRef(false);
  const refresh=useCallback(async()=>{const [s,o]=await Promise.all([getSnapshot(),getOps()]);setBase(s);setOps(o);},[]);
  const doHealth=useCallback(async(c:Connection,force=false)=>{
    if(!healthConsent.current||healthLock.current||(!force&&Date.now()-healthTimer.current<15*60_000))return;
    healthLock.current=true;setHealthBusy(true);
    try {
      const reading=await readHealthConnectMetrics(7);
      if(!healthConsent.current||session.current!==c)return;
      setMetrics(reading.payload.metrics);
      if(!reading.granted.length){setHealthStatus(reading.status==='denied'?'Permission not granted':'Health Connect unavailable');return;}
      if(!reading.payload.metrics.length){setHealthStatus(reading.failed.length?'Some metrics could not be read':'No recent records found');return;}
      const result=await healthUpload(c,reading.payload);
      if(!healthConsent.current||session.current!==c)return;
      healthTimer.current=Date.now();
      setHealthStatus(`${result.applied.length} daily totals synced${result.skipped.length?', '+result.skipped.length+' manual values kept':''}`);
      await setValue('healthSummary',{at:Date.now(),metrics:reading.payload.metrics,status:'Synced'});
    }catch{setHealthStatus('Health totals not uploaded yet. Will retry when online.');}
    finally{healthLock.current=false;setHealthBusy(false);}
  },[]);
  const useSaved=useCallback(()=>setTab(t=>t==='Pages'?'Tasks':t),[]);
  const reloadPages=useCallback(()=>{pagesState.current='loading';pages.current?.reload();},[]);
  const runSync=useCallback(async(c:Connection)=>{
    if(syncLock.current||session.current!==c)return;
    syncLock.current=true;setSyncing(true);
    try{const result=await sync(c);if(session.current!==c)return;setSyncState(result);if(result==='offline'){if(pagesState.current!=='ready')useSaved();}else if(pagesState.current==='failed')reloadPages();await refresh();if(result==='synced'||result==='conflict')void doHealth(c);}
    catch(e){setError(message(e));}
    finally{syncLock.current=false;setSyncing(false);}
  },[refresh,doHealth,useSaved,reloadPages]);
  useEffect(()=>{let active=true;(async()=>{try{const c=await getConnection();const opted=await getValue<boolean>('healthConsent');const cached=await getValue<{metrics:HealthMetric[]}>('healthSummary');if(!active)return;healthConsent.current=!!opted;setHealthOn(!!opted);setMetrics(cached?.metrics??[]);session.current=c;setConn(c);setOrigin(c?.origin??'');await refresh();if(c)void runSync(c);}catch(e){setError(message(e));}finally{if(active)setReady(true);}})();return()=>{active=false;};},[refresh,runSync]);
  useEffect(()=>{
    if(!conn)return;
    const wake=()=>{if(AppState.currentState==='active')void runSync(conn);};
    const network=NetInfo.addEventListener(s=>{if(s.isConnected)wake();});
    const lifecycle=AppState.addEventListener('change',s=>{if(s==='active')wake();});
    const interval=setInterval(wake,30_000);
    return()=>{network();lifecycle.remove();clearInterval(interval);};
  },[conn,runSync]);
  const turnReminders=useCallback(async(on:boolean)=>{
    try{const allowed=on&&await allowReminders();await setValue('reminders',allowed);setRemindersOn(allowed);if(!allowed)await scheduleReminders([]);if(on&&!allowed)setError('Allow notifications for LifeOS in Android settings to get reminders.');}
    catch(e){setError(message(e));}
  },[]);
  useEffect(()=>{if(conn)void getValue<boolean>('reminders').then(saved=>saved===false?undefined:turnReminders(true));},[conn,turnReminders]);
  useEffect(()=>{if(remindersOn&&base)scheduleReminders(planReminders(project(base,ops),today())).catch(e=>setError(message(e)));},[remindersOn,base,ops]);
  const showTab=(t:Tab)=>{if(t==='Pages'&&pagesState.current==='failed'){reloadPages();if(conn)void runSync(conn);}setTab(t);};
  const pair=async()=>{
    if(pairing||syncLock.current)return;
    setPairing(true);setError('');
    try{
      if(conn&&origin.trim().replace(/\/$/,'')!==conn.origin)throw new Error('Reconnect to the same LifeOS server. Disconnect the old account first to switch.');
      const next=await exchange(origin,code);
      const old=await getSnapshot();
      if(old&&old.user.id!==next.user.id){await revoke(next).catch(()=>{});throw new Error('This code belongs to another owner. Your offline changes were preserved.');}
      if(conn&&(next.origin!==conn.origin||next.user.id!==conn.user.id)){await revoke(next).catch(()=>{});throw new Error('Different LifeOS account. Your existing offline data was preserved.');}
      await setConnection(next);session.current=next;setConn(next);setOrigin(next.origin);setCode('');setReconnect(false);await runSync(next);
    }catch(e){setError(message(e));}finally{setPairing(false);}
  };
  const disconnect=()=>{
    if(!conn)return;
    Alert.alert('Disconnect LifeOS?','Only disconnect once pending changes have finished syncing. Cached data will be removed from this phone.',[{text:'Cancel'},{text:'Disconnect',style:'destructive',onPress:async()=>{
      if(syncLock.current||healthLock.current){setError('Wait for the current sync to finish.');return;}
      if((await getOps()).length){setError('Sync or resolve all changes before disconnecting.');return;}
      try{await pages.current?.signOut();await revoke(conn);session.current=null;await setBackgroundSync(false).catch(()=>{});setRemindersOn(false);await scheduleReminders([]);healthConsent.current=false;await clearLocal();setConn(null);setBase(null);setOps([]);setMetrics([]);setHealthOn(false);setReconnect(false);pagesState.current='loading';setTab('Pages');}
      catch{setError('Cannot revoke the connection while offline. Try again when LifeOS is reachable.');}
    }}]);
  };
  const change=async(make:(s:Snapshot)=>Command)=>{
    if(writeLock.current||!conn)return;
    writeLock.current=true;setError('');
    try{const cached=await getSnapshot();if(!cached)throw new Error('Sync once before editing offline.');const latest=project(cached,await getOps());await enqueue(make(latest));await refresh();void runSync(conn);}
    catch(e){setError(message(e));}finally{writeLock.current=false;}
  };
  const toggleHabit=(h:Habit)=>void change(s=>{const p=habitDay(s,h.id,today());return makeDayChange(s,h,today(),p.value?0:1,null);});
  const amount=(h:Habit,sign:number)=>void change(s=>{const p=habitDay(s,h.id,today());return makeDayChange(s,h,today(),Math.min(100000,Math.max(0,Math.round((p.value+sign*(h.step??1))*100)/100)),null);});
  const step=(h:Habit,i:number)=>void change(s=>{const p=habitDay(s,h.id,today());const a=[...(p.stepsDone??Array(h.steps?.length??0).fill(false))];a[i]=!a[i];return makeDayChange(s,h,today(),a.filter(Boolean).length,a);});
  const connectHealth=async()=>{
    setHealthBusy(true);
    const result=await requestHealthConnectPermissions();
    if(result.granted.length){healthConsent.current=true;await setValue('healthConsent',true);setHealthOn(true);setHealthStatus('Permissions granted');if(conn)void doHealth(conn,true);}
    else{setHealthStatus(result.status==='update_required'?'Update Health Connect first':result.status==='unavailable'?'Health Connect is unavailable':'No permission granted');setHealthBusy(false);}
  };
  const pauseHealth=async()=>{healthConsent.current=false;setHealthOn(false);await setValue('healthConsent',false);setHealthStatus('Automatic import paused');};
  const snapshot=base?project(base,ops):null;
  const blocked=ops.find(o=>o.state==='blocked');
  const syncLabel=syncing?'Syncing…':syncState==='synced'?(ops.length?`${ops.length} queued`:'Up to date'):syncState==='reauthorize'?'Reconnect required':syncState==='conflict'?'Review conflict':ops.length?`Offline · ${ops.length} pending`:'Offline · saved on phone';
  if(!ready)return <View style={styles.loading}><ActivityIndicator color={accent}/></View>;
  if(!conn||reconnect)return <KeyboardAvoidingView style={styles.shell} behavior={Platform.OS==='ios'?'padding':undefined}><StatusBar barStyle="light-content"/><ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
    <Text style={styles.brand}>LifeOS</Text><Text style={styles.hint}>Your life, wherever you go.</Text>
    <Card><SectionTitle title={conn?'Reconnect your phone':'Connect to your LifeOS'} detail="Open the updated LifeOS website on your computer. In the account menu, choose Connect Android, generate a one-time code, then paste it here."/>
    <Text style={styles.hint}>Private HTTPS server address</Text><TextInput autoCapitalize="none" autoCorrect={false} keyboardType="url" value={origin} onChangeText={setOrigin} placeholder="https://lifeos.example.ts.net" placeholderTextColor={muted} style={styles.input} editable={!conn}/>
    <Text style={styles.hint}>Pairing code</Text><TextInput secureTextEntry autoCapitalize="none" autoCorrect={false} value={code} onChangeText={setCode} placeholder="Paste the code" placeholderTextColor={muted} style={styles.input}/>
    <Button label={pairing?'Connecting…':'Connect'} onPress={()=>void pair()} disabled={!origin||!code||pairing}/>{conn&&<Button label="Back to offline data" onPress={()=>setReconnect(false)} secondary/>}
    {error&&<Text style={styles.error}>{error}</Text>}
    </Card><Text style={styles.hint}>Connection requires Tailscale and your server awake once. Later changes can be saved on your phone while offline.</Text>
  </ScrollView></KeyboardAvoidingView>;
  const onPages=tab==='Pages';
  return <View style={styles.shell}><StatusBar barStyle="light-content"/>
    {onPages&&<View style={styles.strip}><Text accessibilityLiveRegion="polite" style={styles.hint}>{syncLabel}</Text><Pressable accessibilityRole="button" hitSlop={8} onPress={()=>setTab('Tasks')} style={styles.stripButton}><Text style={{color:accent,fontWeight:'700'}}>On this phone</Text></Pressable></View>}
    <PagesView ref={pages} origin={conn.origin} visible={onPages} onReady={()=>{pagesState.current='ready';}} onFail={()=>{pagesState.current='failed';useSaved();}}/>
    {!onPages&&<><View style={styles.header}>
    <View style={{flex:1}}><Text style={styles.brand}>LifeOS</Text><Text style={styles.hint}>{conn.user.displayName} · {today()}</Text></View><Pressable accessibilityRole="button" onPress={()=>void runSync(conn)} style={styles.status}><Text style={{color:syncState==='synced'?green:accent,fontWeight:'700'}}>{syncLabel}</Text></Pressable>
  </View><ScrollView style={{flex:1}} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
    {error&&<Text style={styles.error}>{error}</Text>}
    {syncState==='reauthorize'&&<Card><Text style={styles.error}>Sign in again to upload your saved changes.</Text><Button label="Reconnect" onPress={()=>setReconnect(true)}/></Card>}
    {blocked&&<Card><SectionTitle title="Review a queued change" detail={blocked.error??'This item was changed on the server.'}/><Text style={styles.hint}>Your local change remains queued. Use the latest server data to resolve it, or keep it pending.</Text><Button secondary label="Discard this conflicting change" onPress={()=>Alert.alert('Discard just this change?','The server version will be kept. Later queued changes remain.',[{text:'Keep'},{text:'Discard',style:'destructive',onPress:async()=>{await discard(blocked.id);await refresh();void runSync(conn);}}])}/></Card>}
    {!snapshot&&<Card><SectionTitle title="First connection needed" detail="Connect to the updated LifeOS web server once to download tasks and habits."/><Button label="Retry sync" onPress={()=>void runSync(conn)}/></Card>}
    {tab==='Tasks'&&snapshot&&<><SectionTitle title="Tasks" detail="Check things off, even when the laptop is asleep."/><Card><TextInput value={title} onChangeText={setTitle} placeholder="Something to do…" placeholderTextColor={muted} style={styles.input} maxLength={300} onSubmitEditing={()=>{if(title.trim()){const value=title.trim();setTitle('');void change(()=>({type:'task.create',task:{id:Crypto.randomUUID(),title:value,dueDate:today()}}));}}}/><Button label="Add task today" disabled={!title.trim()} onPress={()=>{const value=title.trim();setTitle('');void change(()=>({type:'task.create',task:{id:Crypto.randomUUID(),title:value,dueDate:today()}}));}}/></Card>
    {snapshot.tasks.map(t=><Card key={t.id}><View style={styles.row}><View style={{flex:1}}><Text style={[styles.label,t.status==='done'&&{textDecorationLine:'line-through',color:muted}]}>{t.title}</Text><Text style={styles.hint}>{t.dueDate??'Someday'}{t.dueTime?' · '+t.dueTime:''}{t.priority?' · '+t.priority:''}</Text></View><Button secondary label={t.status==='done'?'Reopen':'Done'} onPress={()=>void change(s=>{const current=s.tasks.find(x=>x.id===t.id);if(!current)throw new Error('Task not found');return current.status==='done'?{type:'task.reopen',taskId:t.id,expectedStatus:current.status}:{type:'task.complete',taskId:t.id,today:today(),expectedStatus:current.status};})}/></View></Card>)}
    {!snapshot.tasks.length&&<Text style={styles.hint}>No tasks right now.</Text>}</>}
    {tab==='Habits'&&snapshot&&<><SectionTitle title="Habits" detail="Log water, check-ins and step habits here. The web app shares the same counts."/>
    {snapshot.habits.habits.filter(h=>!h.archivedAt&&h.startDate<=today()).map(h=>{const d=habitDay(snapshot,h.id,today());return <Card key={h.id}><View style={styles.row}><View style={{flex:1}}><Text style={styles.label}>{h.name}</Text><Text style={styles.hint}>{d.value} / {h.target}{h.unit?' '+h.unit:''}</Text></View>{h.autoFrom?<Text style={styles.hint}>From gym</Text>:h.kind==='check'?<Button label={d.value?'Undo':'Log'} secondary onPress={()=>toggleHabit(h)}/>:h.kind==='amount'?<><Button label="−" secondary onPress={()=>amount(h,-1)}/><Button label="+" onPress={()=>amount(h,1)}/></>:null}</View>
      {h.kind==='steps'&&!h.autoFrom&&h.steps?.map((s,i)=><Pressable accessibilityRole="checkbox" accessibilityState={{checked:!!d.stepsDone?.[i]}} style={styles.step} key={i} onPress={()=>step(h,i)}><Text style={{color:text}}>{d.stepsDone?.[i]?'✓':'○'} {s.group? s.group+' · ':''}{s.name}</Text></Pressable>)}</Card>;})}
    </>}
    {tab==='Settings'&&<Card><SectionTitle title="Reminders" detail="Tasks at their time, your list at 8:30, open habits at 20:00 and the reset on Sunday at 18:00. They work offline, from what this phone last synced. Android’s notification settings can silence each kind."/><Button secondary label={remindersOn?'Turn reminders off':'Turn reminders on'} onPress={()=>void turnReminders(!remindersOn)}/></Card>}
    <UpdateCard origin={conn.origin} visible={tab==='Settings'}/><ScreenTimeCard connection={conn} visible={tab==='Health'}/><BackgroundSyncCard healthOn={healthOn} visible={tab==='Health'}/>
    {tab==='Health'&&<><SectionTitle title="Health" detail="Optional Android Health Connect, read-only. Only daily totals are sent to your LifeOS server."/><Card><Text style={styles.label}>Health Connect</Text><Text style={styles.hint}>{healthStatus}</Text>{healthOn?<><Button label="Sync health now" onPress={()=>void doHealth(conn,true)} disabled={healthBusy}/><Button label="Pause automatic health sync" secondary onPress={()=>void pauseHealth()}/><Button label="Review permissions" secondary onPress={()=>void connectHealth()} disabled={healthBusy}/></>:<Button label="Allow Health Connect access" onPress={()=>void connectHealth()} disabled={healthBusy}/>}</Card>
    {healthOn&&(['steps','sleep_minutes','resting_hr'] as const).map(kind=>{const latest=metrics.filter(m=>m.kind===kind).sort((a,b)=>b.date.localeCompare(a.date))[0];return <Card key={kind}><Text style={styles.label}>{kind==='steps'?'Steps':kind==='sleep_minutes'?'Sleep':'Resting heart rate'}</Text><Text style={styles.metric}>{latest?kind==='sleep_minutes'?`${(latest.value/60).toFixed(1)} h`:kind==='resting_hr'?`${latest.value} bpm`:latest.value.toLocaleString():'—'}</Text><Text style={styles.hint}>{latest?.date??'No permitted data available'}</Text></Card>;})}
    {healthOn&&<Card><LastSleep metrics={metrics}/></Card>}
    {healthOn&&expandedKinds.map(kind=>{const latest=metrics.filter(m=>m.kind===kind).sort((a,b)=>b.date.localeCompare(a.date))[0];return <Card key={kind}><Text style={styles.label}>{expandedLabels[kind]}</Text><Text style={styles.metric}>{latest?showExpanded(kind,latest.value):'—'}</Text><Text style={styles.hint}>{latest?.date??'No permitted data available'}</Text></Card>;})}
    <Text style={styles.hint}>Sleep stages and times come from the longest sleep session recorded for its wake day. Sensor values are daily observations, not recovery scores.</Text>
    <Text style={styles.hint}>Health totals sync while LifeOS is open, and in the background when you turn that on. Android permissions can be revoked at any time. Manual values on the server are preserved.</Text></>}
    {tab==='Settings'&&<Card><Text style={styles.label}>Support LifeOS</Text><Text style={styles.hint}>A tip on Ko-fi helps pay for the server LifeOS runs on.</Text><Button label="Support the app" onPress={()=>void Linking.openURL(SUPPORT_URL)}/></Card>}
    <Card><Text style={styles.hint}>Server: {conn.origin}</Text><Button label="Open web LifeOS" onPress={()=>void Linking.openURL(conn.origin)} secondary/><Button label="Disconnect" onPress={disconnect} secondary/></Card>
  </ScrollView><View style={styles.tabs}>{(['Pages','Tasks','Habits','Health','Settings'] as const).map(t=><Pressable key={t} accessibilityRole="tab" accessibilityState={{selected:t===tab}} onPress={()=>showTab(t)} style={[styles.tab,t===tab&&{backgroundColor:'#413957'}]}><Text style={{color:t===tab?accent:muted,fontWeight:'700',fontSize:13}}>{t}</Text></Pressable>)}</View></>}</View>;
}
const styles=StyleSheet.create({shell:{flex:1,backgroundColor:bg,paddingTop:Platform.OS==='android'?(StatusBar.currentHeight??24):44,paddingBottom:20},loading:{flex:1,backgroundColor:bg,justifyContent:'center'},header:{padding:18,flexDirection:'row',alignItems:'center',gap:10},brand:{fontSize:30,fontWeight:'800',color:text},heading:{fontSize:24,fontWeight:'700',color:text},label:{fontSize:16,fontWeight:'600',color:text},hint:{fontSize:13,lineHeight:19,color:muted},error:{color:red,fontSize:14,lineHeight:20},content:{padding:18,gap:10,paddingBottom:24},card:{backgroundColor:panel,borderRadius:18,padding:15,gap:10,borderWidth:1,borderColor:'#39374b'},button:{borderRadius:11,backgroundColor:accent,paddingHorizontal:15,paddingVertical:11,minHeight:42,alignItems:'center',justifyContent:'center'},secondary:{backgroundColor:'#3b3950'},buttonText:{color:bg,fontWeight:'700',fontSize:14},input:{color:text,borderRadius:10,backgroundColor:'#181825',borderWidth:1,borderColor:'#45445a',padding:12,fontSize:16},row:{flexDirection:'row',alignItems:'center',gap:8},step:{padding:8,borderRadius:10,backgroundColor:'#323146'},tabs:{flexDirection:'row',gap:4,padding:12,borderTopWidth:1,borderColor:'#39374b'},strip:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',paddingHorizontal:18,minHeight:40},stripButton:{paddingVertical:8},tab:{flex:1,alignItems:'center',paddingVertical:14,borderRadius:15},status:{padding:8,backgroundColor:panel,borderRadius:10},metric:{fontSize:28,color:text,fontWeight:'800'}});
