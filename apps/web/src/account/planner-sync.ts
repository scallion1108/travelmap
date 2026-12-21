import {create} from 'zustand';
import {account} from './auth';
import type {CloudVersion} from './cloud-api';
import {flushPlanner,savedRevision,syncMetadata,usePlannerStatus,type SyncCheckpoint} from '../services/planner-storage';
import {exportBackup,importBackup,storageFingerprint} from '../services/travel-backup';
import {parseBackup,type TravelBackup} from '../services/backup-format';
import {isEmptyWorkspace} from '../services/route-drafts';
import {usePlacesStore} from '../stores/places-store';
import {useTripsStore} from '../stores/trips-store';

export const syncLabels={
  waiting:'等待同步',syncing:'正在同步',ready:'云同步已开启',synced:'已同步到云端',
  conflict:'同步冲突',incoming:'云端有更新',paused:'已暂停同步',offline:'离线 · 待同步',
  failed:'同步未完成',large:'超出同步容量',invalid:'规划数据异常',stale:'请刷新后同步',
};
type Phase=keyof typeof syncLabels;
type Choice='local'|'remote';
type Review={revision:string; hash:string; local:string; remote:string; time:string};
type SyncState={phase:Phase;time?:string;review?:Review;hasFallback:boolean};
export const useCloudSync=create<SyncState>(()=>({phase:'waiting',hasFallback:false}));
const update=useCloudSync.setState;

// Compare content, not clock skew, map selection or road recalculation.
async function fingerprint(data:TravelBackup){
  const plans=data.plans.map(plan=>{
    const {activeDayId,routeViewMode,updatedAt,favorites,...trip}=plan.trip;
    return {...plan,trip};
  });
  const bytes=new TextEncoder().encode(JSON.stringify([plans,data.favoritePlaces,data.favoriteRoutes,data.bookmarks]));
  const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
  return Array.from(digest,n=>n.toString(16).padStart(2,'0')).join('');
}
function empty(data:TravelBackup){
  return !data.favoritePlaces.length && !data.favoriteRoutes.length && !data.bookmarks?.length &&
    data.plans.length===1 && data.plans[0].strategy==='recommended' && isEmptyWorkspace(data.plans[0].trip);
}
function summary(data:TravelBackup){
  return data.workspace.draft.trip.tripName+' · '+data.favoriteRoutes.length+' 草稿 · '+
    data.plans.filter(p=>p.sourceFavoriteId).length+' 计划 · '+(data.favoritePlaces.length+(data.bookmarks?.length??0))+' 收藏';
}

export function syncAction(base:SyncCheckpoint|undefined,local:string,isEmpty:boolean,remote:string|null,remoteHash?:string){
  if(!remote)return base?'missing':isEmpty?'ready':'push';
  if(remoteHash===local || (base?.revision===remote && base.hash===local))return 'same';
  if(base?.revision===remote)return 'push';
  if(base?base.hash===local:isEmpty)return 'pull';
  return 'conflict';
}

let running=false,again=false,stopped=false,first=true;
let timer:ReturnType<typeof setTimeout>|undefined;
function schedule(delay=1200){
  if(stopped || useCloudSync.getState().phase==='paused')return;
  clearTimeout(timer);
  timer=setTimeout(()=>void synchronize(),delay);
}

export function startPlannerSync(){
  if(!account.user || !account.cloud)return;
  account.provider?.subscribe(user=>{
    if(user?.id!==account.user?.id){stopped=true;clearTimeout(timer);}
  });
  usePlannerStatus.subscribe(({phase},prev)=>{
    if(phase!=='saved'||prev.phase==='saved')return;
    const current=useCloudSync.getState().phase;
    if(current==='synced'||current==='ready')update({phase:'waiting'});
    schedule();
  });
  window.addEventListener('online',()=>schedule(100));
  window.addEventListener('offline',()=>{
    if(useCloudSync.getState().phase!=='paused')update({phase:'offline'});
  });
  document.addEventListener('visibilitychange',()=>{
    if(document.visibilityState==='visible')schedule(400);
  });
  schedule(0);
}

export async function pauseSync(paused:boolean){
  if(running || stopped)return;
  running=true;clearTimeout(timer);
  try{
    await flushPlanner();
    await syncMetadata({...await syncMetadata(),paused});
    update({phase:paused?'paused':'waiting',review:undefined});
    if(!paused)schedule(0);
  }catch{update({phase:'stale'});}
  finally{running=false;}
}

export async function downloadPrevious(){
  try{
    const {fallback}=await syncMetadata();
    if(!fallback)return;
    const url=URL.createObjectURL(new Blob([fallback],{type:'application/json'}));
    const a=document.createElement('a');
    a.href=url;a.download='TravelMap-before-sync.json';a.click();
    setTimeout(()=>URL.revokeObjectURL(url),10000);
  }catch{update({phase:'stale'});}
}

export async function synchronize(choice?:Choice){
  const owner=account.user?.id,cloud=account.cloud;
  if(!owner||!cloud||stopped)return;
  if(running){again=true;return;}
  running=true;
  clearTimeout(timer);
  const review=useCloudSync.getState().review;
  let failure:Phase='stale';
  try{
    await flushPlanner();
    const meta=await syncMetadata();
    const {base}=meta;
    update({hasFallback:!!meta.fallback,time:base?.updated_at});
    if(meta.paused){update({phase:'paused'});return;}
    if(!navigator.onLine){update({phase:'offline'});return;}
    update({phase:'syncing'});
    failure='invalid';
    if(useTripsStore.getState().error || usePlacesStore.getState().storageError)throw new Error();
    const localRevision=savedRevision();
    if(localRevision===undefined){again=true;return;}
    const local=exportBackup(false),hash=await fingerprint(local);
    const initial=first;
    failure='failed';
    const row=await cloud.read(owner,base?.revision);
    if(stopped)return;
    failure='invalid';
    const remote=row&&'payload' in row?parseBackup(row.payload).data:undefined;
    const remoteHash=remote?await fingerprint(remote):undefined;
    let action=syncAction(base,hash,empty(local),row?.revision??null,remoteHash);
    if(action==='missing')throw new Error();
    // Never apply a decision made against a version that has since changed.
    const confirmed=choice && review && review.hash===hash && review.revision===row?.revision;
    if(confirmed && (action==='conflict'||action==='pull'))action=choice==='local'?'push':'pull';
    failure='stale';
    await flushPlanner();
    const latest=await syncMetadata();
    if(stopped)return;
    if(latest.paused || latest.base?.revision!==base?.revision || localRevision!==savedRevision()){
      again=true;return;
    }
    first=false;
    if(action==='ready'){update({phase:'ready',review:undefined});return;}
    const blocked=usePlacesStore.getState().readOnly || location.hash.startsWith('#trip=') ||
      !!document.querySelector('input:focus,textarea:focus,[contenteditable=true]:focus');
    if(row && remote && (action==='conflict' || (action==='pull' && (blocked || (!confirmed && !initial && !empty(local)))))){
      update({phase:action==='conflict'?'conflict':'incoming',review:{
        revision:row.revision,hash,local:summary(local),remote:summary(remote),time:row.updated_at,
      }});
      return;
    }
    let version:CloudVersion|null=row;
    const payload=JSON.stringify(local);
    if(action==='push' && new Blob([payload]).size>4194304){update({phase:'large'});return;}
    if(confirmed && remote){
      meta.fallback=action==='push'?JSON.stringify(remote):payload;
      await syncMetadata(meta);
      update({hasFallback:true});
    }
    if(stopped)return;
    if(savedRevision()!==localRevision){again=true;return;}
    let syncedHash=hash;
    if(action==='pull'){
      if(!remote || !remoteHash)throw new Error();
      importBackup(remote,{duplicates:'replace',restoreWorkspace:true},storageFingerprint(),true);
      await flushPlanner();
      syncedHash=remoteHash;
    }else if(action==='push'){
      failure='failed';
      version=await cloud.write(owner,row?.revision??null,payload);
      if(!version){again=true;return;}
    }
    if(!version || stopped)return;
    failure='stale';
    await flushPlanner();
    if(base?.revision!==version.revision || base?.hash!==syncedHash){
      await syncMetadata({...meta,base:{revision:version.revision,updated_at:version.updated_at,hash:syncedHash}});
    }
    const changed=action!=='pull' && savedRevision()!==localRevision;
    if(changed)again=true;
    update({phase:changed?'waiting':'synced',review:undefined,time:version.updated_at});
  }catch{
    update({phase:navigator.onLine?failure:'offline'});
    if(failure==='failed' && navigator.onLine)schedule(60000);
  }finally{
    running=false;
    if(again){again=false;schedule(500);}
  }
}
