import {useFavoritesStore} from '../apps/web/src/stores/favorites-store';
import {beforeEach,afterEach,describe,it,expect,vi} from 'vitest';
import {createRouteStore,useRouteStore,routeCache,routeTotals} from '../apps/web/src/stores/route-store';
import {usePlacesStore,restoreSaved,STORAGE_KEY} from '../apps/web/src/stores/places-store';
import {useRouteLibrary,captureTrip,validateSnapshot,LIBRARY_KEY} from '../apps/web/src/stores/route-library-store';
import {routeInputKey} from '../packages/geo-utils/src/route-plan';
import {seedPlaces} from '../apps/web/src/services/places';
import type {DrivingRoute,RoutingPoint} from '../packages/shared-types/src';
const points=seedPlaces.slice(0,2).map(p=>({id:p.id,name:p.name,coordinate:p.coordinate}));
function planned(dayId:string,p=points):DrivingRoute{return {id:`route-${dayId}`,dayId,strategy:'recommended',complete:true,coordinateSystem:'WGS84',provider:'amap',updatedAt:new Date().toISOString(),totalDistanceMeters:1200,totalDurationSeconds:180,segments:[{id:`${p[0].id}>${p[1].id}`,originId:p[0].id,destinationId:p[1].id,originName:p[0].name,destinationName:p[1].name,status:'ready',distanceMeters:1200,durationSeconds:180,geometry:p.map(p=>[p.coordinate.longitude,p.coordinate.latitude]),roads:[],warnings:[],updatedAt:new Date().toISOString()}]};}
const dayInputs=['day-1','day-2','day-3'].map(dayId=>({dayId,points}));
beforeEach(()=>{useFavoritesStore.setState({places:[],error:'',message:''});const values=new Map<string,string>();vi.stubGlobal('localStorage',{getItem:(k:string)=>values.get(k)??null,setItem:(k:string,v:string)=>values.set(k,v)});usePlacesStore.setState({...restoreSaved(null),readOnly:false});useRouteLibrary.setState({favorites:[],backup:null,editingId:null,viewingId:null,error:'',message:''});});
afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals();});
describe('all-day routing',()=>{
  it('keeps three routes, switches cached days without API calls, and replans only changed days',async()=>{
    vi.useFakeTimers();const calculate=vi.fn(async(p:RoutingPoint[],_s:unknown,_signal:unknown,id='day-1')=>planned(id,p)),store=createRouteStore({calculate});
    store.getState().syncTrip('trip-a',dayInputs,'day-1');await vi.advanceTimersByTimeAsync(650);expect(calculate).toHaveBeenCalledTimes(3);expect(routeTotals(store.getState().dailyRoutes)).toMatchObject({distance:3600,duration:540,segments:3,complete:true});
    const second=store.getState().dailyRoutes['day-2'].route;
    for(const dayId of ['day-2','day-3','day-1'])store.getState().syncTrip('trip-a',dayInputs,dayId);await vi.advanceTimersByTimeAsync(1000);expect(calculate).toHaveBeenCalledTimes(3);expect(Object.keys(store.getState().dailyRoutes)).toHaveLength(3);
    const changed=[{dayId:'day-1',points:[...points].reverse()},...dayInputs.slice(1)];store.getState().syncTrip('trip-a',changed,'day-1');await vi.advanceTimersByTimeAsync(650);expect(calculate).toHaveBeenCalledTimes(4);expect(store.getState().dailyRoutes['day-2'].route).toBe(second);
    store.getState().syncTrip('trip-a',changed.slice(1),'day-2');expect(store.getState().dailyRoutes['day-1']).toBeUndefined();store.getState().syncTrip('trip-a',[],'day-2');
  });
  it('uses saved geometry first, requests missing days, and preserves valid routes on another day failure',async()=>{
    vi.useFakeTimers();const calculate=vi.fn(async(_p:RoutingPoint[],_s:unknown,_signal:unknown,id='day-1')=>{if(id==='day-3')throw new Error('quota');return planned(id);}),store=createRouteStore({calculate});
    store.getState().hydrate('saved','recommended',{'day-1':{inputKey:routeInputKey(points,'recommended'),route:planned('day-1')}});
    store.getState().syncTrip('saved',dayInputs,'day-1');expect(store.getState().route?.dayId).toBe('day-1');await vi.advanceTimersByTimeAsync(650);expect(calculate).toHaveBeenCalledTimes(2);
    expect(store.getState().dailyRoutes['day-3'].status).toBe('error');expect(routeTotals(store.getState().dailyRoutes)).toMatchObject({distance:2400,complete:false});expect(Object.keys(routeCache(store.getState().dailyRoutes))).toHaveLength(2);store.getState().syncTrip('saved',[],'day-1');
  });
});
function seedTrip(){
  const trip=restoreSaved({tripId:'trip-original',tripName:'三日测试旅行',days:dayInputs.map(d=>({id:d.dayId})),stops:dayInputs.flatMap(d=>points.map(p=>({dayId:d.dayId,placeId:p.id,role:'visit'})))});usePlacesStore.setState({...trip,readOnly:false});
  useRouteStore.setState({tripId:trip.tripId,strategy:'recommended',dailyRoutes:Object.fromEntries(dayInputs.map(d=>[d.dayId,{points,inputKey:routeInputKey(points,'recommended'),status:'ready',route:planned(d.dayId),error:''}]))});return trip;
}
describe('route snapshots',()=>{
  it('persists full snapshots, reads without overwriting the workspace, and creates isolated editable copies',()=>{
    seedTrip();useRouteLibrary.getState().toggleFavorite();const favorite=useRouteLibrary.getState().favorites[0],originalJson=localStorage.getItem(STORAGE_KEY),frozen=JSON.stringify(favorite);
    expect(JSON.parse(localStorage.getItem(LIBRARY_KEY)!).favorites[0].snapshot.trip.stops).toHaveLength(6);
    useRouteLibrary.getState().open(favorite.id);expect(usePlacesStore.getState()).toMatchObject({readOnly:true,routeViewMode:'overview'});
    usePlacesStore.getState().selectDay('day-3');usePlacesStore.getState().removeStop(points[0].id);usePlacesStore.getState().renameTrip('禁止修改');usePlacesStore.getState().addDay();expect(usePlacesStore.getState().stops).toHaveLength(6);expect(localStorage.getItem(STORAGE_KEY)).toBe(originalJson);expect(JSON.stringify(useRouteLibrary.getState().favorites[0])).toBe(frozen);
    useRouteLibrary.getState().editCopy();expect(usePlacesStore.getState().readOnly).toBe(false);expect(usePlacesStore.getState().tripId).not.toBe('trip-original');usePlacesStore.getState().renameTrip('独立副本');expect(JSON.stringify(useRouteLibrary.getState().favorites[0])).toBe(frozen);
    useRouteLibrary.getState().saveEdit(false);expect(useRouteLibrary.getState().favorites).toHaveLength(2);useRouteLibrary.getState().returnToDraft();expect(usePlacesStore.getState().tripName).toBe('三日测试旅行');
  });
  it('renames/unfavorites only records, explicitly updates an edited snapshot, and keeps original plan',()=>{
    seedTrip();useRouteLibrary.getState().toggleFavorite();const favorite=useRouteLibrary.getState().favorites[0];useRouteLibrary.getState().rename(favorite.id,'收藏别名');expect(usePlacesStore.getState().tripName).toBe('三日测试旅行');
    useRouteLibrary.getState().open(favorite.id);useRouteLibrary.getState().editCopy();usePlacesStore.getState().renameTrip('更新后的收藏');useRouteLibrary.getState().saveEdit(true);expect(useRouteLibrary.getState().favorites).toHaveLength(1);expect(useRouteLibrary.getState().favorites[0].favoriteName).toBe('更新后的收藏');
    useRouteLibrary.getState().remove(favorite.id);expect(useRouteLibrary.getState().favorites).toHaveLength(0);expect(usePlacesStore.getState().stops).toHaveLength(6);useRouteLibrary.getState().returnToDraft();expect(usePlacesStore.getState().tripId).toBe('trip-original');
  });
  it('rejects invalid geometry but retains recalculation parameters and stable place coordinates',()=>{
    seedTrip();const snapshot=captureTrip();expect(validateSnapshot(snapshot)?.cache['day-1'].route.segments).toHaveLength(1);
    snapshot.cache['day-1'].route.segments[0].geometry=[[999,99],[100,26]];const restored=validateSnapshot(snapshot)!;expect(restored.cache['day-1']).toBeUndefined();expect(restored.cache['day-2']).toBeDefined();expect(restored.trip.stops).toHaveLength(6);expect(restored.trip.snapshotPlaces[0].coordinate).toEqual(points[0].coordinate);
  });
  it('reports quota failures without falsely toggling the favorite state',()=>{
    seedTrip();vi.stubGlobal('localStorage',{setItem:()=>{throw new Error('quota');},getItem:()=>null});useRouteLibrary.getState().toggleFavorite();expect(useRouteLibrary.getState().favorites).toHaveLength(0);expect(useRouteLibrary.getState().error).toContain('未保存');
  });
});

it('keeps original snapshots and global place favorites independent from draft and copy edits',()=>{
  seedTrip();useRouteLibrary.getState().toggleFavorite();const original=useRouteLibrary.getState().favorites[0],snapshot=JSON.stringify(original.snapshot);
  usePlacesStore.getState().removeStop(points[0].id);usePlacesStore.getState().renameTrip('已修改的草稿');
  useFavoritesStore.getState().toggle(seedPlaces[0]);useRouteLibrary.getState().open(original.id);
  expect(usePlacesStore.getState().stops).toHaveLength(6);expect(usePlacesStore.getState().favorites).toEqual([seedPlaces[0].id]);
  useFavoritesStore.getState().remove(seedPlaces[0].id);useFavoritesStore.getState().toggle(seedPlaces[1]);useRouteLibrary.getState().editCopy();
  usePlacesStore.getState().removeStop(points[1].id);expect(JSON.stringify(useRouteLibrary.getState().favorites[0].snapshot)).toBe(snapshot);
  useRouteLibrary.getState().returnToDraft();expect(usePlacesStore.getState().tripName).toBe('已修改的草稿');expect(usePlacesStore.getState().stops).toHaveLength(5);
  expect(usePlacesStore.getState().favorites).toEqual([seedPlaces[1].id]);expect(JSON.stringify(useRouteLibrary.getState().favorites[0].snapshot)).toBe(snapshot);
});
