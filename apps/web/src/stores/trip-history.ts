import {create} from 'zustand';
import type {RouteStrategy} from '@travelmap/shared-types';
import {applyingImport} from '../services/storage-transaction';
import {stopDay} from '../services/trip-days';
import {usePlacesStore,type PlacesState} from './places-store';
import {useRouteStore} from './route-store';
import {useFavoritesStore,type FavoritePlace} from './favorites-store';

const keys=['days','stops','startDate','tripName','budget','flights','customPlaces'] as const;
type Snapshot=Pick<PlacesState,typeof keys[number]|'activeDayId'|'routeViewMode'> & {strategy:RouteStrategy};
type Edit={before:Snapshot;after:Snapshot;label:string;at:number;favorite?:FavoritePlace};
interface History {
  edits:Edit[];
  cursor:number;
  go:(cursor:number)=>void;
  undo:()=>void;
  redo:()=>void;
}
const limit=30;
let restoring=false;

// The planner updates these arrays immutably. Keep shared references, never route geometry or photos.
function snapshot(p:PlacesState,strategy=useRouteStore.getState().strategy):Snapshot{
  const {days,stops,startDate,tripName,budget,flights,customPlaces,activeDayId,routeViewMode}=p;
  return {days,stops,startDate,tripName,budget,flights,customPlaces,activeDayId,routeViewMode,strategy};
}
function describe(a:Snapshot,b:Snapshot){
  if(a.strategy!==b.strategy)return '调整驾车偏好';
  if(a.tripName!==b.tripName)return '修改行程名称';
  if(a.startDate!==b.startDate)return '调整出发日期';
  if(a.days.length!==b.days.length)return a.days.length>b.days.length?'删除旅行日':'新增旅行日';
  if(a.customPlaces.length!==b.customPlaces.length)return a.customPlaces.length>b.customPlaces.length?'删除自定义地点':'添加自定义地点';
  if(a.customPlaces!==b.customPlaces)return a.customPlaces.some((p,i)=>p.coordinate!==b.customPlaces[i].coordinate)?'拖动自定义地点':'重命名自定义地点';
  if(a.flights!==b.flights)return '调整航班';
  if(a.stops!==b.stops){
    if(a.stops.length!==b.stops.length)return a.stops.length>b.stops.length?'移除地点':'添加地点';
    if(a.stops.some((s,i)=>stopDay(s)!==stopDay(b.stops[i])))return '移动地点到其他日期';
    if(a.stops.some((s,i)=>s.placeId!==b.stops[i].placeId))return '调整地点顺序';
    return '调整地点安排';
  }
  return a.budget!==b.budget?'修改旅行预算':'调整当日安排';
}

export const useTripHistory=create<History>((set,get)=>({
  edits:[],cursor:0,
  undo:()=>get().go(get().cursor-1),
  redo:()=>get().go(get().cursor+1),
  go:target=>{
    const {edits,cursor}=get();
    const current=usePlacesStore.getState();
    if(current.readOnly||applyingImport||restoring||target===cursor||
      !Number.isInteger(target)||target<0||target>edits.length)return;
    const {strategy,...values}=target<cursor?edits[target].before:edits[target-1].after;
    restoring=true;
    try{
      // Normal subscriptions persist the edit and invalidate affected routes.
      usePlacesStore.setState({...values,viewRevision:current.viewRevision+1,selectedId:null,
        focusId:null,temporarySelection:null,nearbyPoint:null});
      if(strategy!==useRouteStore.getState().strategy)useRouteStore.getState().setStrategy(strategy);
      if(current.customPlaces!==values.customPlaces){
        const favorites=useFavoritesStore.getState();
        const crossed=edits.slice(Math.min(cursor,target),Math.max(cursor,target));
        for(const place of values.customPlaces){
          const prior=current.customPlaces.find(p=>p.id===place.id);
          if(prior===place)continue;
          const removed=crossed.find(e=>e.favorite?.destinationId===place.id)?.favorite;
          if(!prior&&removed)favorites.restorePlace({...removed,place});
          else favorites.update(place);
        }
        for(const edit of crossed){
          const id=edit.favorite?.destinationId;
          if(id&&!values.customPlaces.some(p=>p.id===id))favorites.remove(id);
        }
      }
      set({cursor:target});
    }finally{restoring=false;}
  }
}));

function push(before:Snapshot,after:Snapshot,favorite?:FavoritePlace){
  const {edits,cursor}=useTripHistory.getState();
  const next=edits.slice(0,cursor);
  next.push({before,after,label:describe(before,after),at:Date.now(),favorite});
  if(next.length>limit)next.shift();
  useTripHistory.setState({edits:next,cursor:next.length});
}
function clear(){
  if(useTripHistory.getState().edits.length)useTripHistory.setState({edits:[],cursor:0});
}
usePlacesStore.subscribe((p,prev)=>{
  if(restoring)return;
  if(p.tripId!==prev.tripId||p.readOnly||prev.readOnly){clear();return;}
  if(!keys.some(k=>p[k]!==prev[k]&&JSON.stringify(p[k])!==JSON.stringify(prev[k])))return;
  if(applyingImport){clear();return;}
  // Reverse geocoding is part of the drag, even if the user edited another stop while waiting.
  if(p.customPlaces!==prev.customPlaces&&p.customPlaces.length===prev.customPlaces.length){
    const resolved=p.customPlaces.find((v,i)=>v.coordinate===prev.customPlaces[i].coordinate&&
      v.addressProvider==='amap'&&v.address!==prev.customPlaces[i].address);
    if(resolved){
      const enrich=(snapshot:Snapshot)=>{
        const matches=snapshot.customPlaces.some(v=>v.id===resolved.id&&v.coordinate===resolved.coordinate);
        if(!matches)return snapshot;
        return {...snapshot,customPlaces:snapshot.customPlaces.map(v=>v.id===resolved.id?
          {...v,address:resolved.address,addressProvider:resolved.addressProvider}:v)};
      };
      useTripHistory.setState(h=>({edits:h.edits.map(e=>({...e,before:enrich(e.before),after:enrich(e.after)}))}));
      return;
    }
  }
  const removed=p.customPlaces.length<prev.customPlaces.length?
    prev.customPlaces.find(a=>!p.customPlaces.some(b=>a.id===b.id)):undefined;
  const favorite=removed?useFavoritesStore.getState().places.find(f=>f.destinationId===removed.id):undefined;
  push(snapshot(prev),snapshot(p),favorite);
});
useRouteStore.subscribe((s,prev)=>{
  if(restoring||s.strategy===prev.strategy)return;
  const p=usePlacesStore.getState();
  if(p.readOnly||applyingImport||s.hydrationRevision!==prev.hydrationRevision){clear();return;}
  push(snapshot(p,prev.strategy),snapshot(p,s.strategy));
});
