import {account} from './auth';
import {useCloudSync} from './planner-sync';
import {readGuestPlanner,storageKeys} from '../services/planner-db';
import {flushPlanner,savedRevision,syncMetadata} from '../services/planner-storage';
import {readLegacyPlanner} from '../services/storage-transaction';
import {validateBackup,type TravelBackup} from '../services/backup-format';
import {importBackup,previewImport,storageFingerprint} from '../services/travel-backup';
import {seedPlaces} from '../services/places';
import {isEmptyWorkspace} from '../services/route-drafts';
import {restoreSaved,usePlacesStore} from '../stores/places-store';
import type {FavoriteRoute,TripSnapshot} from '../stores/route-library-store';
import {useTripsStore} from '../stores/trips-store';

type Records=Record<string,string>;
const [workingKey,placesKey,libraryKey,strategyKey,plansKey]=storageKeys;

// Build the same validated snapshot used by file restore, without loading any
// guest stores into the signed-in application's Zustand instances.
export function guestBackup(records:Records){
  const library=JSON.parse(records[libraryKey]??'{"favorites":[]}');
  const saved=JSON.parse(records[plansKey]??'{"version":1,"plans":[]}');
  const working=JSON.parse(records[workingKey]??'null');
  if(saved?.version!==1 || !Array.isArray(saved.plans) || !Array.isArray(library?.favorites))
    throw new Error('游客行程库格式无法识别。');
  const drafts:FavoriteRoute[]=library.favorites;
  const snapshots:TripSnapshot[]=[...saved.plans];
  const activeId=saved.activeTripId??working?.tripId;
  // Older releases persisted just the editable trip, without a plan library.
  const trip=restoreSaved(working);
  if(working && !snapshots.some(s=>s.trip.tripId===trip.tripId)){
    if(working.stops && trip.stops.length!==working.stops.length)throw new Error('游客行程中有无法识别的地点。');
    snapshots.push({trip,cache:{},strategy:records[strategyKey]??'recommended',snapshotVersion:1,
      endDate:'',statistics:{distance:0,duration:0,segments:0,complete:false}} as TripSnapshot);
  }
  const mirror=working && snapshots.find(s=>s.trip.tripId===trip.tripId);
  if(mirror && working.stops?.length!==undefined && working.stops.length!==mirror.trip.stops.length)
    throw new Error('游客编辑记录与保存的站点数量不一致。请返回游客空间，确认行程并保存后再导入。');
  const plans=snapshots.filter(s=>s.sourceFavoriteId || s.strategy!=='recommended' ||
    drafts.some(d=>d.tripId===s.trip.tripId) || !isEmptyWorkspace(s.trip));
  const active=plans.find(s=>s.trip.tripId===activeId)??plans[0];
  const catalog=[...seedPlaces,...trip.snapshotPlaces,...trip.customPlaces,...trip.onlinePlaces];
  const places=records[placesKey]!==undefined ? JSON.parse(records[placesKey]).places :
    trip.favorites.map(id=>({id:'favorite-'+id,destinationId:id,place:catalog.find(p=>p.id===id),favoritedAt:null}));
  if(!active && !drafts.length && !library.bookmarks?.length && places.length===0)return null;
  // A favorites-only backup needs a valid envelope, but its empty placeholder
  // must never be added to the account's list of trips.
  const draft=active??{snapshotVersion:1,trip:restoreSaved(null),cache:{},strategy:'recommended'};
  const {data,warnings}=validateBackup({format:'TravelMapBackup',version:2,exportedAt:new Date().toISOString(),
    plans:active?plans:[draft],activeTripId:draft.trip.tripId,workspace:{draft,returnTrip:null,editingRouteId:null},
    favoritePlaces:places,favoriteRoutes:drafts,bookmarks:library.bookmarks??[]});
  return {data,warnings,options:{restoreWorkspace:!!active,duplicates:'keep' as const}};
}

async function source(){
  const saved=await readGuestPlanner();
  if(saved)return {records:saved.records,stamp:String(saved.revision)};
  const records=readLegacyPlanner();
  return {records,stamp:JSON.stringify(records)};
}

export async function readGuest(){
  const owner=account.user?.id;
  if(!owner)throw new Error('请先登录。');
  const {records,stamp}=await source();
  const guest=guestBackup(records);
  if(!guest)return null;
  await flushPlanner();
  const revision=savedRevision();
  if(revision===undefined)throw new Error('请先完成本机保存。');
  return {...guest,owner,stamp,revision};
}
export type GuestSource=NonNullable<Awaited<ReturnType<typeof readGuest>>>;

// A promoted trip keeps the link to its draft, but a single-trip import
// never carries the guest's unrelated favorites or other plans.
export function selectJourney(data:TravelBackup,id:string):TravelBackup {
  const plan=data.plans.find(s=>s.trip.tripId===id);
  if(!plan)throw new Error('找不到所选行程。');
  function isolate(snapshot:TripSnapshot){
    const {trip}=snapshot;
    const onlinePlaces=trip.onlinePlaces.filter(p=>trip.stops.some(s=>s.placeId===p.id));
    return {...snapshot,trip:{...trip,onlinePlaces,favorites:[]}};
  }
  const draft=isolate(plan);
  const favoriteRoutes=data.favoriteRoutes.filter(r=>r.tripId===id || r.tripId===plan.sourceTripId ||
    (!plan.sourceTripId && r.id===plan.sourceFavoriteId)).map(r=>({...r,snapshot:isolate(r.snapshot)}));
  return {...data,plans:[draft],activeTripId:id,workspace:{draft,returnTrip:null,editingRouteId:null},
    favoriteRoutes,favoritePlaces:[],bookmarks:[]};
}
export function previewGuest(guest:GuestSource,selected:string){
  const data=selected?selectJourney(guest.data,selected):guest.data;
  const {plans,places,routes,bookmarks}=previewImport(data,guest.options);
  const additions={
    journeys:plans.records.slice(plans.records.length-plans.added).map(p=>p.snapshot.trip),
    drafts:routes.records.slice(routes.records.length-routes.added),places:places.added,bookmarks:bookmarks.added,
  };
  const duplicates=plans.duplicates+places.duplicates+routes.duplicates+bookmarks.duplicates;
  return {...guest,data,additions,duplicates,total:plans.added+places.added+routes.added+bookmarks.added};
}

export type GuestPreview=ReturnType<typeof previewGuest>;
export async function importGuest(preview:GuestPreview){
  if(!preview.total || !account.user || preview.owner!==account.user.id)throw new Error('请重新查看游客数据。');
  if((await source()).stamp!==preview.stamp)throw new Error('游客数据已变化，请重新预览。');
  // Also check the persisted revision in case a different tab wrote to this account.
  await flushPlanner();
  try{await syncMetadata();}
  catch{throw new Error('账号数据尚未保存或已在其他标签页更新，请检查保存状态后刷新。');}
  if(savedRevision()!==preview.revision)throw new Error('账号数据已变化，请重新预览。');
  if(usePlacesStore.getState().readOnly || useTripsStore.getState().error)
    throw new Error('请先返回可编辑的行程并确认已保存。');
  if(['conflict','incoming','stale','invalid','syncing'].includes(useCloudSync.getState().phase))
    throw new Error('请先在账号中检查云同步状态，再导入。');
  importBackup(preview.data,preview.options,storageFingerprint());
  await flushPlanner();
  if(savedRevision()===undefined)throw new Error('本机保存未完成。游客原件仍保留，请检查存储空间。');
}
