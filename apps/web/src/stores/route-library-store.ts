import {plannerStorage,hasPlannerDatabase} from '../services/planner-storage';
import {useFavoritesStore} from './favorites-store';
import {clearShareUrl} from '../services/share-url';
import {create} from 'zustand';
import type {DailyRouteCache,RouteStrategy,DrivingRoute} from '@travelmap/shared-types';
import {usePlacesStore,restoreSaved,savedFromState,type Saved} from './places-store';
import {useRouteStore,routeCache,routeTotals} from './route-store';
import {tripPlaces} from '../services/trip-catalog';
import {dayDate} from '../services/trip-days';
import {roadPoints,routeStops} from '../services/journey';
import {routeInputKey,routeStrategies} from '../../../../packages/geo-utils/src/route-plan';
export const LIBRARY_KEY='travelmap-route-library-v1';
export interface TripSnapshot {sharedOrigin?:string;sourceFavoriteId?:string;sourceTripId?:string;sourceRevision?:string;trip:Saved;strategy:RouteStrategy;cache:Record<string,DailyRouteCache>;endDate:string;statistics:{distance:number;duration:number;segments:number;complete:boolean};snapshotVersion:1}
export interface FavoriteRoute {id:string;tripId:string;favoriteName:string;favoritedAt:string;snapshot:TripSnapshot}
let copyGuard:(snapshot:TripSnapshot)=>string|null=()=>null;
export function registerTripCopyGuard(guard:(snapshot:TripSnapshot)=>string|null){copyGuard=guard;return ()=>{copyGuard=()=>null;};}
const copy=<T,>(value:T):T=>JSON.parse(JSON.stringify(value));
export function captureTrip():TripSnapshot{
  const p=usePlacesStore.getState(),r=useRouteStore.getState();const trip=savedFromState(p);
  trip.snapshotPlaces=tripPlaces(p).filter(place=>place.source!=='user'&&place.source!=='amap'&&p.stops.some(s=>s.placeId===place.id));
  const cache=r.tripId===p.tripId?routeCache(r.dailyRoutes):{};
  for(const [dayId,entry]of Object.entries(cache)){
    const points=roadPoints(trip,tripPlaces(trip),dayId);
    if(!trip.days.some(d=>d.id===dayId)||entry.inputKey!==routeInputKey(points,r.strategy))delete cache[dayId];
  }
  const statistics={distance:0,duration:0,segments:0,complete:true};
  for(const day of trip.days){const route=cache[day.id]?.route;if(!route){if(routeStops(trip,day.id).length>=2)statistics.complete=false;continue;}statistics.complete&&=route.complete;for(const segment of route.segments)if(segment.status==='ready'){statistics.distance+=segment.distanceMeters??0;statistics.duration+=segment.durationSeconds??0;statistics.segments++;}}
  return copy({trip,strategy:r.strategy,cache,endDate:dayDate(p.startDate,p.days.length-1),statistics,snapshotVersion:1});
}
export function validateSnapshot(value:unknown):TripSnapshot|null{
  if(!value||typeof value!=='object')return null;const raw=value as TripSnapshot;
  if(raw.snapshotVersion!==1||!raw.trip||!Object.hasOwn(routeStrategies,raw.strategy))return null;
  const trip=restoreSaved(raw.trip),places=tripPlaces(trip),cache:Record<string,DailyRouteCache>={};
  for(const day of trip.days){
    const candidate=raw.cache?.[day.id],points=roadPoints(trip,places,day.id);
    const route=candidate?.route;
    if(!route||candidate.inputKey!==routeInputKey(points,raw.strategy)||!Array.isArray(route.segments)||route.segments.length!==Math.max(0,points.length-1)||route.coordinateSystem!=='WGS84')continue;
    const valid=route.segments.every((s,i)=>s&&s.originId===points[i]?.id&&s.destinationId===points[i+1]?.id&&Array.isArray(s.warnings)&&s.warnings.every(w=>typeof w==='string')&&Array.isArray(s.geometry)&&s.geometry.length<200000&&(s.status==='unavailable'?s.geometry.length===0:s.status==='ready'&&s.geometry.length>=2&&typeof s.distanceMeters==='number'&&s.distanceMeters>=0&&Number.isFinite(s.distanceMeters)&&typeof s.durationSeconds==='number'&&s.durationSeconds>=0&&Number.isFinite(s.durationSeconds)&&s.geometry.every(c=>Array.isArray(c)&&c.length===2&&c.every(Number.isFinite)&&Math.abs(c[0])<=180&&Math.abs(c[1])<=90)));
    if(!valid)continue;
    const clean:DrivingRoute={...route,dayId:day.id,strategy:raw.strategy,complete:route.segments.every(s=>s.status==='ready'),totalDistanceMeters:route.segments.reduce((n,s)=>n+(s.status==='ready'?s.distanceMeters??0:0),0),totalDurationSeconds:route.segments.reduce((n,s)=>n+(s.status==='ready'?s.durationSeconds??0:0),0)};
    cache[day.id]={inputKey:candidate.inputKey,route:clean};
  }
  const stats=raw.statistics;
  const statistics=stats&&[stats.distance,stats.duration,stats.segments].every(n=>typeof n==='number'&&Number.isFinite(n)&&n>=0)?stats:{distance:0,duration:0,segments:0,complete:false};
  const source=raw.sourceFavoriteId;
  return {trip,strategy:raw.strategy,cache,statistics,
    ...(typeof raw.sharedOrigin==='string'&&/^shared-[0-9a-f]{64}$/.test(raw.sharedOrigin)?{sharedOrigin:raw.sharedOrigin}:{}),endDate:dayDate(trip.startDate,trip.days.length-1),snapshotVersion:1,
    ...(typeof source==='string'&&/^[\w-]{1,100}$/.test(source)?{sourceFavoriteId:source,
      ...(typeof raw.sourceTripId==='string'&&/^[\w-]{1,100}$/.test(raw.sourceTripId)?{sourceTripId:raw.sourceTripId}:{}),
      ...(typeof raw.sourceRevision==='string'&&raw.sourceRevision.length<=40?{sourceRevision:raw.sourceRevision}:{})}:{})};
}
function restoreBookmarks(value:unknown):FavoriteRoute[]{
  if(!Array.isArray(value))return [];
  const items=new Map<string,FavoriteRoute>();
  for(const item of value){
    const snapshot=validateSnapshot(item?.snapshot);
    if(!snapshot||!/^shared-[0-9a-f]{64}$/.test(snapshot.trip.tripId)||typeof item.favoritedAt!=='string')continue;
    const {tripId,tripName}=snapshot.trip;
    items.set(tripId,{id:tripId,tripId,favoriteName:tripName,favoritedAt:item.favoritedAt,snapshot});
  }
  return [...items.values()];
}
function restoreLibrary(){
  try{const raw=JSON.parse(plannerStorage.getItem(LIBRARY_KEY)||'{}');const favorites:FavoriteRoute[]=Array.isArray(raw.favorites)?raw.favorites.flatMap((f:FavoriteRoute)=>{const snapshot=validateSnapshot(f?.snapshot);return snapshot&&typeof f.id==='string'&&typeof f.favoriteName==='string'&&f.favoriteName.trim()&&typeof f.favoritedAt==='string'?[{...f,tripId:snapshot.trip.tripId,favoriteName:f.favoriteName.slice(0,80),snapshot}]:[];}).slice(0,30):[];return {favorites,bookmarks:restoreBookmarks(raw.bookmarks),backup:validateSnapshot(raw.backup),editingId:typeof raw.editingId==='string'?raw.editingId:null};}catch{return {favorites:[],bookmarks:[],backup:null,editingId:null};}
}
interface LibraryState {
  bookmarks:FavoriteRoute[];
  sharedPreview:TripSnapshot|null;
  bookmark(snapshot:TripSnapshot,replace?:boolean):boolean;
  unbookmark(id:string):boolean;
  favorites:FavoriteRoute[];backup:TripSnapshot|null;viewingId:string|null;viewingShared:boolean;editingId:string|null;message:string;error:string;toggleFavorite():void;open(id:string):void;openShared(snapshot:TripSnapshot):boolean;returnToDraft():void;editCopy():void;saveEdit(replace:boolean):void;remove(id:string):void;rename(id:string,name:string):void}
function apply(snapshot:TripSnapshot,readOnly:boolean){
  usePlacesStore.getState().cancelSelection();
  useRouteStore.getState().hydrate(snapshot.trip.tripId,snapshot.strategy,copy(snapshot.cache));
  usePlacesStore.setState({...copy(snapshot.trip),favorites:useFavoritesStore.getState().places.map(f=>f.destinationId),readOnly,routeViewMode:'overview',viewRevision:usePlacesStore.getState().viewRevision+1,selectedId:null,focusId:null,temporarySelection:null,tab:'plan',nearbyPoint:null});
}
export const useRouteLibrary=create<LibraryState>((set,get)=>{
  const persist=(next:Partial<LibraryState>)=>{const state={...get(),...next};try{const json=JSON.stringify({version:1,favorites:state.favorites,bookmarks:state.bookmarks,backup:state.backup,editingId:state.editingId});if(!hasPlannerDatabase()&&json.length>4000000)throw new Error('full');plannerStorage.setItem(LIBRARY_KEY,json);set({...next,error:''});return true;}catch{set({error:'操作未保存。本机存储空间不足或不可用，请整理草稿和收藏后重试。',message:''});return false;}};
  const save=(replaceId?:string)=>{
    const snapshot=captureTrip(),existing=get().favorites.find(f=>replaceId?f.id===replaceId:f.tripId===snapshot.trip.tripId);
    if(existing)snapshot.trip.tripId=existing.tripId;
    if(!existing&&get().favorites.length>=30){set({error:'最多保存 30 条路线草稿，请先整理已有草稿。'});return false;}
    const favorite:FavoriteRoute={id:existing?.id??crypto.randomUUID(),tripId:snapshot.trip.tripId,favoriteName:snapshot.trip.tripName,favoritedAt:new Date().toISOString(),snapshot};
    return persist({favorites:[...get().favorites.filter(f=>f.id!==favorite.id),favorite],message:existing?'已更新草稿':'已保存草稿'});
  };
  return {...restoreLibrary(),sharedPreview:null,viewingId:null,viewingShared:false,message:'',error:'',
    bookmark:(snapshot,replace=false)=>{
      const {tripId,tripName}=snapshot.trip;
      if(!/^shared-[0-9a-f]{64}$/.test(tripId))return false;
      const existing=get().bookmarks.find(b=>b.tripId===tripId);
      if(existing&&!replace)return false;
      const entry={id:tripId,tripId,favoriteName:tripName,favoritedAt:new Date().toISOString(),snapshot:copy(snapshot)};
      return persist({bookmarks:[entry,...get().bookmarks.filter(b=>b.tripId!==tripId)],message:''});
    },
    unbookmark:id=>persist({bookmarks:get().bookmarks.filter(b=>b.tripId!==id),message:'已取消路线收藏'}),
    toggleFavorite:()=>{if(!usePlacesStore.getState().readOnly)save();},
    remove:id=>{persist({favorites:get().favorites.filter(f=>f.id!==id),message:'已删除草稿，行程和相册仍保留。'});},
    rename:(id,name)=>{name=name.trim();if(!name||name.length>80)return;persist({favorites:get().favorites.map(f=>f.id===id?{...f,favoriteName:name,snapshot:{...f.snapshot,trip:{...f.snapshot.trip,tripName:name,updatedAt:new Date().toISOString()}}}:f),message:'草稿名称已更新'});},
    open:id=>{const favorite=get().favorites.find(f=>f.id===id);if(!favorite)return;
      if(!get().backup&&!persist({backup:captureTrip()}))return;
      clearShareUrl();set({viewingId:id,sharedPreview:null,viewingShared:false,editingId:null,message:'正在预览草稿，原行程已保留。'});apply(favorite.snapshot,true);
    },
    openShared:snapshot=>{
      if(!get().backup&&!persist({backup:captureTrip()}))return false;
      set({viewingId:null,sharedPreview:snapshot,viewingShared:true,editingId:null,message:'',error:''});apply(snapshot,true);return true;
    },
    returnToDraft:()=>{const backup=get().backup;if(!backup)return;clearShareUrl();apply(backup,false);persist({backup:null,viewingId:null,sharedPreview:null,viewingShared:false,editingId:null,message:'已返回原行程'});},
    editCopy:()=>{const p=usePlacesStore.getState();if(!p.readOnly)return;const snapshot=captureTrip();snapshot.trip.tripId=`trip-${crypto.randomUUID()}`;snapshot.trip.tripName=`${snapshot.trip.tripName.slice(0,75)} · 副本`;snapshot.trip.createdAt=new Date().toISOString();
      const copyError=copyGuard(snapshot);if(copyError){set({error:copyError,message:''});return;}
      if(!persist({editingId:get().viewingId,viewingId:null,message:'正在编辑副本；完成后请选择更新原草稿或另存新草稿。'}))return;apply(snapshot,false);
    },
    saveEdit:replace=>{const id=get().editingId;if(replace&&!get().favorites.some(f=>f.id===id)){set({error:'原草稿已删除，请另存为新草稿。'});return;}if(save(replace?id??undefined:undefined))persist({editingId:null});},
  };
});
