import {plannerStorage} from '../services/planner-storage';
import {bookStay,readStay,readRental} from '../services/journey';
import type {Rental,Stay} from '@travelmap/shared-types';
import {normalizeBudget,type Budget} from '../services/budget';
import {validTiming,type Timing} from '../services/flight-plan';
import {quoteId,restoreFlights,type Quote} from '../services/flights';
import {applyingImport} from '../services/storage-transaction';
import {useFavoritesStore} from './favorites-store';
import {tripPlaces} from '../services/trip-catalog';
import { create } from 'zustand';
import type { Place, PlaceCategory, PlanDay, PlanStop, DestinationRole, Coordinate, TemporarySelection, RouteViewMode } from '@travelmap/shared-types';
import { assertWgs84 } from '@travelmap/geo-utils';
import { categories, seedPlaces } from '../services/places';
import { onlinePlaces, PlaceApiError } from '../services/online-places';
import { DEFAULT_DAY,MAX_TRIP_DAYS,stopDay,stopsForDay,validStartDate,dayColor } from '../services/trip-days';
let reverseController:AbortController|undefined;
export const STORAGE_KEY = 'travelmap-phase2-v1';
export type Saved = {budget:Budget|null;flights:Quote[];region:string;travelMode:'china-driving';tripId:string;tripName:string;createdAt:string;updatedAt:string;routeViewMode:RouteViewMode;snapshotPlaces:Place[];days:PlanDay[];activeDayId:string;startDate:string;favorites: string[];stops: PlanStop[];customPlaces: Place[];onlinePlaces:Place[]};
export function restoreSaved(value: unknown): Saved {
  const empty: Saved = {budget:null,flights:[],region:'southwest',travelMode:'china-driving',tripId:'trip-local',tripName:'我的旅行计划',createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),routeViewMode:'day',snapshotPlaces:[],days:[{id:DEFAULT_DAY}],activeDayId:DEFAULT_DAY,startDate:'',favorites:[],stops:[],customPlaces:[],onlinePlaces:[]};
  if (!value || typeof value !== 'object') return empty;
  const v = value as Partial<Saved>;
  const customPlaces = Array.isArray(v.customPlaces) ? v.customPlaces.filter((p): p is Place => {
    try { return typeof p?.id === 'string' && p.id.startsWith('custom-') && typeof p.name==='string' && p.name.length>0 && p.name.length<=80 && typeof p.address==='string' && typeof p.updatedAt==='string' && p.source==='user' && Object.hasOwn(categories,p.category) && (assertWgs84(p.coordinate),true); } catch { return false; }
  }).slice(0,200) : [];
  const uniqueCustom = [...new Map(customPlaces.map(p=>[p.id,p])).values()];
  const remote=Array.isArray(v.onlinePlaces)?v.onlinePlaces.filter((p):p is Place=>{
    try{return p?.source==='amap'&&typeof p.sourceId==='string'&&/^[A-Za-z0-9]{5,40}$/.test(p.sourceId)&&p.id===`amap-${p.sourceId}`&&typeof p.name==='string'&&p.name.length>0&&p.name.length<=160&&typeof p.address==='string'&&typeof p.updatedAt==='string'&&Object.hasOwn(categories,p.category)&&(assertWgs84(p.coordinate),true);}catch{return false;}
  }).slice(0,500):[];
  const savedOnline=[...new Map(remote.map(p=>[p.id,p])).values()];
  const snapshotPlaces=Array.isArray(v.snapshotPlaces)?v.snapshotPlaces.filter((p):p is Place=>{try{return p?.source!=='user'&&p?.source!=='amap'&&typeof p?.id==='string'&&typeof p.name==='string'&&p.name.length>0&&p.name.length<=160&&typeof p.source==='string'&&Object.hasOwn(categories,p.category)&&(assertWgs84(p.coordinate),true);}catch{return false;}}).slice(0,1000):[];
  const valid = new Set([...snapshotPlaces,...seedPlaces,...uniqueCustom,...savedOnline].map(p=>p.id));
  const favorites = Array.isArray(v.favorites) ? [...new Set(v.favorites.filter(id=>valid.has(id)))] : [];
  const days:PlanDay[]=Array.isArray(v.days)?[...new Map(v.days.filter(d=>d&&typeof d.id==='string'&&/^[a-zA-Z0-9-]{1,80}$/.test(d.id)).map((d,i)=>[d.id,{id:d.id,flightTiming:validTiming(d.flightTiming),color:typeof d.color==='string'&&/^#[0-9a-fA-F]{6}$/.test(d.color)?d.color:dayColor({},i)}])).values()].slice(0,MAX_TRIP_DAYS):[];
  if(!days.length)days.push({id:DEFAULT_DAY});
  const rentalDay=days.findIndex(d=>v.days?.find(x=>x?.id===d.id)?.rental);
  if(rentalDay>=0)days[rentalDay].rental=readRental(v.days?.find(x=>x?.id===days[rentalDay].id)?.rental,days,rentalDay);
  const dayIds=new Set(days.map(d=>d.id)),activeDayId=typeof v.activeDayId==='string'&&dayIds.has(v.activeDayId)?v.activeDayId:days[0].id;
  const stops:PlanStop[]=[],seen=new Set<string>();
  if(Array.isArray(v.stops))for(const s of v.stops){
    if(!s||!valid.has(s.placeId)||!['visit','lodging','waypoint'].includes(s.role))continue;
    const dayId=dayIds.has(s.dayId??DEFAULT_DAY)?(s.dayId??DEFAULT_DAY):days[0].id,key=JSON.stringify([dayId,s.placeId]);
    if(seen.has(key))continue;seen.add(key);stops.push({placeId:s.placeId,role:s.role,dayId,
      ...(s.role==='lodging'&&s.carryOver===true?{carryOver:true}:{}),
      ...(s.role==='lodging'&&readStay(s.stay)?{stay:readStay(s.stay),carryOver:true}:{}),
      ...(s.role!=='lodging'&&Number.isInteger(s.visitMinutes)&&s.visitMinutes!>=0&&s.visitMinutes!<=720?{visitMinutes:s.visitMinutes}:{})});
  }
  return {...empty,budget:normalizeBudget(v.budget,days,stops),flights:restoreFlights(v.flights),region:typeof v.region==='string'&&v.region.trim()?v.region.slice(0,80):empty.region,tripId:typeof v.tripId==='string'&&/^[\w-]{1,100}$/.test(v.tripId)?v.tripId:empty.tripId,tripName:typeof v.tripName==='string'&&v.tripName.trim()?v.tripName.trim().slice(0,80):empty.tripName,createdAt:typeof v.createdAt==='string'?v.createdAt:empty.createdAt,updatedAt:typeof v.updatedAt==='string'?v.updatedAt:empty.updatedAt,routeViewMode:v.routeViewMode==='overview'?'overview':'day',snapshotPlaces,days,activeDayId,startDate:validStartDate(v.startDate)?v.startDate:'',customPlaces:uniqueCustom,favorites,stops,onlinePlaces:savedOnline.filter(p=>favorites.includes(p.id)||stops.some(s=>s.placeId===p.id))};
}
function loadSaved(): Saved {try {return restoreSaved(JSON.parse(plannerStorage.getItem(STORAGE_KEY)||'null'));}catch{return restoreSaved(null);}}
export interface PlacesState extends Saved {
  readOnly:boolean;viewRevision:number;setOverview():void;renameTrip(name:string):void;
  bookHotel(place:Place,first:number,until:number,stay:Stay & {totalCents?:number}):void;
  cancelHotel(id:string):void;
  setRental(first:number,rental?:Rental):void;
  setVisitMinutes(dayId:string,placeId:string,minutes?:number):void;
  setBudget(budget:Budget):void;
  setFlightTiming(dayId:string,timing:Timing):void;
  setAirport(key:string,side:'from'|'to',name:string):void;
  addFlight(row:Quote):void;removeFlight(key:string):void;
  addDay():void;selectDay(id:string):void;deleteDay(id:string):void;setStartDate(date:string):void;moveStopToDay(id:string,targetDayId:string,follow?:boolean):void;
  setStopRole(id:string,role:DestinationRole):void;
  relocateCustom(id:string,coordinate:Coordinate<'WGS84'>):void;
  selectedId: string | null; focusId: string | null; focusRevision: number;
  temporarySelection: TemporarySelection | null; legendOpen: boolean;
  beginSelection(point: Coordinate<'WGS84'>): void; cancelSelection(): void; toggleFromMap(id:string): void; toggleLegend():void;
  tab: 'explore' | 'plan' | 'favorites' | 'routes' | 'plans'; planTarget?:string; category: PlaceCategory | 'all'; favoritesOnly: boolean;
  nearbyPoint: Coordinate<'WGS84'> | null; storageError: boolean;
  select(id: string | null, fly?: boolean): void; setTab(tab: PlacesState['tab'],planTarget?:string): void;
  setCategory(category: PlacesState['category']): void; toggleFavorite(id: string): void;
  addStop(id: string, role?: DestinationRole, stayInList?: boolean): void; removeStop(id: string): void; moveStop(id:string,toIndex:number):void;
  addCustom(name: string, point: Coordinate<'WGS84'>, role: DestinationRole): void;
  renameCustom(id: string, name: string): boolean;
  deleteCustom(id: string): void;
  rememberOnline(place:Place):void;
  showNearby(point: Coordinate<'WGS84'> | null): void;
}
export const usePlacesStore = create<PlacesState>((set,get)=>({
  ...loadSaved(),favorites:useFavoritesStore.getState().places.map(f=>f.destinationId),readOnly:false,viewRevision:0,
  setOverview:()=>set(s=>({routeViewMode:'overview',viewRevision:s.viewRevision+1,selectedId:null,temporarySelection:null,tab:'plan'})),
  renameTrip:name=>{if(!get().readOnly&&name.trim()&&name.trim().length<=80)set({tripName:name.trim()});},
  selectedId:null,focusId:null,focusRevision:0,temporarySelection:null,legendOpen:false,tab:'explore',category:'all',favoritesOnly:false,nearbyPoint:null,storageError:false,
  beginSelection:coordinate=>{if(get().readOnly)return;
    assertWgs84(coordinate);reverseController?.abort();const controller=new AbortController();reverseController=controller;
    const requestId=crypto.randomUUID();set({selectedId:null,temporarySelection:{coordinate,isTemporary:true,addressStatus:'loading',requestId}});
    void onlinePlaces.reverseGeocode(coordinate,controller.signal).then(result=>{
      set(s=>s.temporarySelection?.requestId===requestId?{temporarySelection:{...s.temporarySelection,result,addressStatus:'ready'}}:{});
    }).catch(error=>{if(controller.signal.aborted)return;set(s=>s.temporarySelection?.requestId===requestId?{temporarySelection:{...s.temporarySelection,addressStatus:error instanceof PlaceApiError&&error.code==='NOT_CONFIGURED'?'unavailable':'error',message:error instanceof Error?error.message:'地址查询失败。'}}:{});});
  },
  cancelSelection:()=>{reverseController?.abort();set({temporarySelection:null});},
  toggleFromMap:id=>{reverseController?.abort();set(s=>({selectedId:s.selectedId===id?null:id,temporarySelection:null}));},
  toggleLegend:()=>set(s=>({legendOpen:!s.legendOpen})),
  select:(id,fly=false)=>{reverseController?.abort();set(s=>({selectedId:id,temporarySelection:null,...(fly&&id ? {focusId:id,focusRevision:s.focusRevision+1} : {})}));},
  setTab:(tab,planTarget)=>set({tab,planTarget,nearbyPoint:null,...(tab==='favorites'||tab==='routes'||tab==='plans'?{selectedId:null,temporarySelection:null}:{})}),setCategory:category=>set({category}),
  toggleFavorite:id=>{const place=tripPlaces(get()).find(p=>p.id===id);if(place)useFavoritesStore.getState().toggle(place);},
  bookHotel:(place,first,until,stay)=>set(s=>{
    if(stay.totalCents!=null&&(!Number.isSafeInteger(stay.totalCents)||stay.totalCents<0||stay.totalCents>99999900))return {};
    if(s.readOnly||first<0||until>s.days.length||until<=first||!readStay(stay))return {};
    return {stops:bookStay(s,place.id,first,until,stay),activeDayId:s.days[first].id,routeViewMode:'day',viewRevision:s.viewRevision+1,
      onlinePlaces:place.source==='amap'?[...s.onlinePlaces.filter(p=>p.id!==place.id),place]:s.onlinePlaces};
  }),
  cancelHotel:id=>set(s=>s.readOnly?{}:{stops:s.stops.filter(t=>t.stay?.bookingId!==id)}),
  setRental:(first,rental)=>set(s=>s.readOnly||rental&&!readRental(rental,s.days,first)?{}:{
    days:s.days.map((d,i)=>({...d,rental:i===first?rental:undefined}))}),
  setVisitMinutes:(dayId,placeId,minutes)=>set(s=>s.readOnly||minutes!==undefined&&(!Number.isInteger(minutes)||minutes<0||minutes>720)?{}:{
    stops:s.stops.map(t=>t.placeId===placeId&&stopDay(t)===dayId?{...t,visitMinutes:minutes}:t)}),
  setBudget:budget=>set(s=>s.readOnly?{}:{budget:normalizeBudget(budget,s.days,s.stops)}),
  setFlightTiming:(dayId,timing)=>set(s=>s.readOnly||!validTiming(timing)?{}:{days:s.days.map(d=>d.id===dayId?{...d,flightTiming:timing}:d)}),
  setAirport:(key,side,name)=>set(s=>s.readOnly?{}:{flights:s.flights.map(f=>quoteId(f)===key?{...f,[side]:name}:f)}),
  addFlight:row=>set(s=>s.readOnly||s.flights.some(f=>quoteId(f)===quoteId(row))?{}:{flights:restoreFlights([...s.flights,row])}),
  removeFlight:key=>set(s=>s.readOnly?{}:{flights:s.flights.filter(f=>quoteId(f)!==key)}),
  addDay:()=>{if(get().readOnly||get().days.length>=MAX_TRIP_DAYS)return;reverseController?.abort();const id=`day-${crypto.randomUUID()}`;set(s=>({days:[...s.days,{id,color:dayColor({},s.days.length)}],routeViewMode:'day',viewRevision:s.viewRevision+1,activeDayId:id,selectedId:null,focusId:null,temporarySelection:null,tab:'plan'}));},
  selectDay:id=>{if(!get().days.some(d=>d.id===id))return;reverseController?.abort();set(s=>({activeDayId:id,routeViewMode:'day',viewRevision:s.viewRevision+1,selectedId:null,focusId:null,temporarySelection:null}));},
  deleteDay:id=>{if(get().readOnly)return;const state=get(),index=state.days.findIndex(d=>d.id===id);if(index<0||state.days.length<=1)return;reverseController?.abort();set(s=>({budget:normalizeBudget(s.budget,s.days.filter(d=>d.id!==id),s.stops.filter(stop=>stopDay(stop)!==id)),days:s.days.filter(d=>d.id!==id).map(d=>d.rental?.endDayId===id?{...d,rental:undefined}:d),stops:s.stops.filter(stop=>stopDay(stop)!==id),activeDayId:s.activeDayId===id?s.days[index===0?1:index-1].id:s.activeDayId,selectedId:null,focusId:null,temporarySelection:null}));},
  setStartDate:startDate=>{if(get().readOnly)return;if(startDate===''||validStartDate(startDate))set({startDate});},
  addStop:(id,role='visit',stayInList=false)=>set(s=>s.readOnly?{}:({stops:s.stops.some(x=>x.placeId===id&&stopDay(x)===s.activeDayId)?s.stops:[...s.stops,{placeId:id,role,dayId:s.activeDayId,...(role==='lodging'?{carryOver:true}:{})}],routeViewMode:'day',tab:stayInList?s.tab:'plan'})),
  removeStop:id=>set(s=>s.readOnly?{}:({stops:s.stops.filter(x=>x.placeId!==id||stopDay(x)!==s.activeDayId)})),
  moveStop:(id,toIndex)=>set(s=>{if(s.readOnly)return {};const current=stopsForDay(s.stops,s.activeDayId);const from=current.findIndex(x=>x.placeId===id);if(from<0||toIndex<0||toIndex>=current.length)return {};current.splice(toIndex,0,...current.splice(from,1));let next=0;return {stops:s.stops.map(stop=>stopDay(stop)===s.activeDayId?current[next++]:stop)};}),
  moveStopToDay:(id,targetDayId,follow=false)=>set(s=>{
    const stop=s.stops.find(x=>x.placeId===id&&stopDay(x)===s.activeDayId);
    if(s.readOnly||!stop||!s.days.some(d=>d.id===targetDayId)||follow&&stop.stay||
      s.stops.some(x=>stopDay(x)===targetDayId&&(x.placeId===id||follow&&stop.role==='lodging'&&x.role==='lodging')))return {};
    const stops=s.stops.filter(x=>x!==stop);
    const lodging=follow?stops.findIndex(x=>stopDay(x)===targetDayId&&x.role==='lodging'):-1;
    stops.splice(lodging<0?stops.length:lodging,0,{...stop,dayId:targetDayId});
    return {stops,focusId:null,selectedId:follow?id:null,
      ...(follow?{activeDayId:targetDayId,routeViewMode:'day' as const,tab:'plan' as const,viewRevision:s.viewRevision+1}:{})};
  }),
  setStopRole:(id,role)=>set(s=>{
    const stop=s.stops.find(x=>x.placeId===id&&stopDay(x)===s.activeDayId);
    if(s.readOnly||!stop||stop.stay||stop.role===role)return {};
    if(role==='lodging'){
      if(s.stops.some(x=>stopDay(x)===s.activeDayId&&x.role==='lodging'))return {};
      return {stops:[...s.stops.filter(x=>x!==stop),{placeId:id,dayId:s.activeDayId,role,carryOver:true}]};
    }
    return {stops:s.stops.map(x=>x===stop?{placeId:id,dayId:s.activeDayId,role,visitMinutes:x.visitMinutes}:x)};
  }),
  relocateCustom:(id,coordinate)=>{
    const s=get(),original=s.customPlaces.find(p=>p.id===id);
    if(s.readOnly||!original||original.source!=='user'||s.stops.some(x=>x.placeId===id&&x.stay))return;
    assertWgs84(coordinate);
    if(original.coordinate.latitude===coordinate.latitude&&original.coordinate.longitude===coordinate.longitude)return;
    const moved:Place={...original,coordinate,address:'地图手动选点 · 未查询地址',addressProvider:undefined,updatedAt:new Date().toISOString()};
    set({customPlaces:s.customPlaces.map(p=>p===original?moved:p)});
    useFavoritesStore.getState().update(moved);
    void onlinePlaces.reverseGeocode(coordinate).then(result=>{
      const current=get(),place=current.customPlaces.find(p=>p.id===id);
      if(!result.address||current.readOnly||current.tripId!==s.tripId||place?.coordinate!==coordinate)return;
      const resolved={...place,address:result.address,addressProvider:result.provider};
      set({customPlaces:current.customPlaces.map(p=>p===place?resolved:p)});
      useFavoritesStore.getState().update(resolved);
    }).catch(()=>{ /* Coordinates remain usable without the address service. */ });
  },
  addCustom:(name,point,role)=>{if(get().readOnly)return;
    assertWgs84(point);name=name.trim();if(!name || name.length>80 || get().customPlaces.length>=200)return;
    const id=`custom-${crypto.randomUUID()}`;
    const place: Place={id,name,coordinate:point,address:'地图手动选点 · 未查询地址',category:role==='lodging'?'hotel':'viewpoint',source:'user',sourceId:id,coordinateRole:'user-picked',updatedAt:new Date().toISOString(),description:'用户在地图上选取的位置，尚未核验入口或道路可达性。'};
    const selection=get().temporarySelection;
    if(selection?.result?.address&&selection.coordinate.longitude===point.longitude&&selection.coordinate.latitude===point.latitude){place.address=selection.result.address;place.addressProvider='amap';}
    reverseController?.abort();
    set(s=>({customPlaces:[...s.customPlaces,place],stops:[...s.stops,{placeId:id,role,dayId:s.activeDayId,...(role==='lodging'?{carryOver:true}:{})}],selectedId:id,temporarySelection:null,routeViewMode:'day',tab:'plan'}));
  },
  renameCustom:(id,name)=>{if(get().readOnly)return false;
    name=name.trim();
    if(!name || name.length>80 || !get().customPlaces.some(p=>p.id===id&&p.source==='user'))return false;
    set(s=>({customPlaces:s.customPlaces.map(p=>p.id===id?{...p,name,updatedAt:new Date().toISOString()}:p)}));
    const updated=get().customPlaces.find(p=>p.id===id);if(updated)useFavoritesStore.getState().update(updated);
    return true;
  },
  deleteCustom:id=>{if(get().readOnly)return;
    if(!get().customPlaces.some(p=>p.id===id&&p.source==='user'))return;
    set(s=>({customPlaces:s.customPlaces.filter(p=>p.id!==id),stops:s.stops.filter(stop=>stop.placeId!==id),favorites:s.favorites.filter(f=>f!==id),selectedId:s.selectedId===id?null:s.selectedId,focusId:s.focusId===id?null:s.focusId}));
    useFavoritesStore.getState().remove(id);
  },
  rememberOnline:place=>{
    if(place.source!=='amap')return;assertWgs84(place.coordinate);
    set(s=>({onlinePlaces:[...s.onlinePlaces.filter(p=>p.id!==place.id),place]}));
  },
  showNearby:nearbyPoint=>set({nearbyPoint,tab:'explore',category:'all'}),
}));
export function savedFromState(state:Saved):Saved{return {budget:state.budget,flights:state.flights,region:state.region,travelMode:state.travelMode,tripId:state.tripId,tripName:state.tripName,createdAt:state.createdAt,updatedAt:new Date().toISOString(),routeViewMode:state.routeViewMode,snapshotPlaces:state.snapshotPlaces,days:state.days,activeDayId:state.activeDayId,startDate:state.startDate,favorites:state.favorites,stops:state.stops,customPlaces:state.customPlaces,onlinePlaces:state.onlinePlaces.filter(p=>state.favorites.includes(p.id)||state.stops.some(stop=>stop.placeId===p.id))};}
usePlacesStore.subscribe((state,previous)=>{
  if(state.readOnly||applyingImport)return;
  const keys=['budget','flights','tripId','tripName','days','activeDayId','startDate','routeViewMode','favorites','stops','customPlaces','onlinePlaces','snapshotPlaces'] as const;
  if(!keys.some(key=>state[key]!==previous[key])&&state.readOnly===previous.readOnly)return;
  try {plannerStorage.setItem(STORAGE_KEY,JSON.stringify({version:3,...savedFromState(state)}));if(state.storageError)usePlacesStore.setState({storageError:false});}
  catch {usePlacesStore.setState({storageError:true});}
});

useFavoritesStore.subscribe((state,previous)=>{if(state.places!==previous.places)usePlacesStore.setState({favorites:state.places.map(f=>f.destinationId)});});
