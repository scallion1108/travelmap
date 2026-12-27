import {plannerStorage} from '../services/planner-storage';
import {create} from 'zustand';
import type {Place} from '@travelmap/shared-types';
import {assertWgs84} from '@travelmap/geo-utils';
import {seedPlaces,categories} from '../services/places';
export const FAVORITES_KEY='travelmap-saved-places-v1';
export interface FavoritePlace {id:string;destinationId:string;place:Place;favoritedAt:string|null}
function valid(p:Place){try{return typeof p?.id==='string'&&typeof p.name==='string'&&typeof p.address==='string'&&Object.hasOwn(categories,p.category)&&(assertWgs84(p.coordinate),true);}catch{return false;}}
export function restoreFavoritePlaces(raw:unknown):FavoritePlace[]{if(!Array.isArray(raw))return [];return [...new Map(raw.filter(f=>f&&typeof f.id==='string'&&f.destinationId===f.place?.id&&valid(f.place)).map(f=>[f.destinationId,{id:f.id,destinationId:f.destinationId,place:f.place,favoritedAt:typeof f.favoritedAt==='string'&&Number.isFinite(Date.parse(f.favoritedAt))?f.favoritedAt:null}])).values()];}
function load(){try{const saved=plannerStorage.getItem(FAVORITES_KEY);if(saved!==null)return restoreFavoritePlaces(JSON.parse(saved).places);const legacy=JSON.parse(plannerStorage.getItem('travelmap-phase2-v1')||'{}'),catalog=[...seedPlaces,...legacy.customPlaces??[],...legacy.onlinePlaces??[]];const records=(Array.isArray(legacy.favorites)?legacy.favorites:[]).flatMap((id:string)=>{const place=catalog.find(p=>p?.id===id);return place&&valid(place)?[{id:`favorite-${crypto.randomUUID()}`,destinationId:id,place,favoritedAt:null}]:[];});const places=restoreFavoritePlaces(records);plannerStorage.setItem(FAVORITES_KEY,JSON.stringify({version:1,places}));return places;}catch{return [];}}
export interface FavoriteFilters {query:string;region:string;category:string;days:string;sort:string}
export const emptyFilters=():FavoriteFilters=>({query:'',region:'',category:'',days:'',sort:'recent'});
interface FavoritesState {places:FavoritePlace[];placeFilters:FavoriteFilters;routeFilters:FavoriteFilters;message:string;error:string;setFilters(tab:'places'|'routes',value:Partial<FavoriteFilters>):void;toggle(place:Place):void;remove(id:string):void;update(place:Place):void;restorePlace(record:FavoritePlace):void}
export const useFavoritesStore=create<FavoritesState>((set,get)=>{
  const save=(places:FavoritePlace[],message:string)=>{try{plannerStorage.setItem(FAVORITES_KEY,JSON.stringify({version:1,places}));set({places,message,error:''});}catch{set({error:'地点收藏未保存：本机存储不可用或空间不足。',message:''});}};
  return {places:load(),placeFilters:emptyFilters(),routeFilters:emptyFilters(),message:'',error:'',setFilters:(tab,value)=>set(s=>tab==='places'?{placeFilters:{...s.placeFilters,...value}}:{routeFilters:{...s.routeFilters,...value}}),
    toggle:place=>{if(!valid(place))return;if(get().places.some(f=>f.destinationId===place.id)){get().remove(place.id);return;}save([...get().places,{id:`favorite-${crypto.randomUUID()}`,destinationId:place.id,place:JSON.parse(JSON.stringify(place)),favoritedAt:new Date().toISOString()}],'已收藏地点');},
    restorePlace:record=>{
      if(!get().places.some(f=>f.destinationId===record.destinationId))save([...get().places,record],'已恢复地点收藏');
      else get().update(record.place);
    },
    remove:id=>save(get().places.filter(f=>f.destinationId!==id),'已取消地点收藏，地点和行程仍保留'),
    update:place=>{if(get().places.some(f=>f.destinationId===place.id))save(get().places.map(f=>f.destinationId===place.id?{...f,place:JSON.parse(JSON.stringify(place))}:f),'收藏地点资料已同步');},
  };
});
export const placeRegion=(place:Place)=>place.address.split(/[ ·，,]/).filter(Boolean)[0]||'地区未知';
export function sortFavorites<T>(items:T[],sort:string,name:(v:T)=>string,date:(v:T)=>string|null){return [...items].sort((a,b)=>sort==='name'?name(a).localeCompare(name(b),'zh-CN'):(sort==='oldest'?1:-1)*((Date.parse(date(a)||'')||0)-(Date.parse(date(b)||'')||0)));}
