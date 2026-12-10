import {useFavoritesStore} from '../apps/web/src/stores/favorites-store';
import {beforeEach,afterEach,describe,it,expect,vi} from 'vitest';
import {restoreSaved,usePlacesStore,STORAGE_KEY} from '../apps/web/src/stores/places-store';
import {destinationDisplays} from '../apps/web/src/services/destination-display';
import {stopsForDay,dayDate,validStartDate,MAX_TRIP_DAYS} from '../apps/web/src/services/trip-days';
import {seedPlaces} from '../apps/web/src/services/places';
import {createRouteStore} from '../apps/web/src/stores/route-store';
import type {DrivingRoute,RoutingPoint} from '../packages/shared-types/src';

beforeEach(()=>{useFavoritesStore.setState({places:[],error:'',message:''});
  const values=new Map<string,string>();vi.stubGlobal('localStorage',{getItem:(key:string)=>values.get(key)??null,setItem:(key:string,value:string)=>values.set(key,value)});
  usePlacesStore.setState({...restoreSaved(null),selectedId:null,focusId:null,temporarySelection:null,storageError:false});
});
afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals();});
const store=()=>usePlacesStore.getState();
describe('multi-day draft',()=>{
  it('migrates legacy drafts without changing place IDs, roles or sequence',()=>{
    const restored=restoreSaved({favorites:['meili'],stops:[{placeId:'lijiang',role:'visit'},{placeId:'meili',role:'lodging'}]});
    expect(restored.days).toEqual([{id:'day-1'}]);expect(restored.activeDayId).toBe('day-1');
    expect(restored.stops).toEqual([{placeId:'lijiang',role:'visit',dayId:'day-1'},{placeId:'meili',role:'lodging',dayId:'day-1'}]);
    expect(restored.favorites).toEqual(['meili']);
  });
  it('supports repeat visits across days, isolates order/removal, and restores every day',()=>{
    store().addStop('lijiang');store().addStop('meili');store().addDay();const second=store().activeDayId;
    store().addStop('meili');store().addStop('lijiang','lodging');store().addStop('lijiang');store().moveStop('lijiang',0);
    expect(stopsForDay(store().stops,second).map(s=>s.placeId)).toEqual(['lijiang','meili']);
    expect(stopsForDay(store().stops,'day-1').map(s=>s.placeId)).toEqual(['lijiang','meili']);
    store().removeStop('meili');expect(stopsForDay(store().stops,'day-1')).toHaveLength(2);
    expect(restoreSaved(JSON.parse(localStorage.getItem(STORAGE_KEY)!))).toMatchObject({days:store().days,activeDayId:second,stops:store().stops});
  });
  it('moves custom places to another day without changing identity, and renumbers S/C separately',()=>{
    store().addStop('lijiang');store().addCustom('住宿',seedPlaces[0].coordinate,'lodging');const custom=store().customPlaces[0];store().addDay();const second=store().activeDayId;
    store().addStop('meili');store().selectDay('day-1');store().moveStopToDay(custom.id,second);
    expect(store().customPlaces[0]).toEqual(custom);expect(stopsForDay(store().stops,'day-1').map(s=>s.placeId)).toEqual(['lijiang']);
    expect(destinationDisplays(store().stops,[...seedPlaces,custom],second).map(d=>[d.displayCode,d.id,d.role])).toEqual([['S1','meili','visit'],['C1',custom.id,'lodging']]);
    store().addStop('meili');const before=store().stops;store().moveStopToDay('meili',second);expect(store().stops).toBe(before);
  });
  it('deletes a day while keeping catalog/favorites, protects last day, and cleans global custom references',()=>{
    store().addCustom('共用地点',seedPlaces[0].coordinate,'visit');const id=store().customPlaces[0].id;store().toggleFavorite(id);
    store().addDay();const second=store().activeDayId;store().addStop(id);store().addDay();const third=store().activeDayId;store().addStop(id);store().deleteDay(second);
    expect(store().days.map(d=>d.id)).toEqual(['day-1',third]);expect(store().favorites).toContain(id);expect(store().customPlaces).toHaveLength(1);
    store().deleteCustom(id);expect(store().stops).toHaveLength(0);store().deleteDay(third);expect(store().activeDayId).toBe('day-1');store().deleteDay('day-1');expect(store().days).toHaveLength(1);
  });
  it('validates persisted day metadata, keeps per-day duplicates separate, and bounds new days',()=>{
    const restored=restoreSaved({days:[null,{id:'day-2'},{id:'day-2'},{id:'../../bad'}],activeDayId:'unknown',startDate:'2026-02-30',stops:[{placeId:'meili',dayId:'unknown',role:'visit'}]});
    expect(restored.days).toMatchObject([{id:'day-2'}]);expect(restored.activeDayId).toBe('day-2');expect(restored.startDate).toBe('');expect(restored.stops[0].dayId).toBe('day-2');
    for(let i=0;i<MAX_TRIP_DAYS+2;i++)store().addDay();expect(store().days).toHaveLength(MAX_TRIP_DAYS);
  });
  it('uses calendar dates across leap/month/year boundaries without local timezone shifts',()=>{
    expect(dayDate('2028-02-28',2)).toBe('2028-03-01');expect(dayDate('2026-12-31',1)).toBe('2027-01-01');expect(validStartDate('2026-02-29')).toBe(false);
    store().setStartDate('2026-12-31');store().setStartDate('invalid');expect(store().startDate).toBe('2026-12-31');store().setStartDate('');expect(store().startDate).toBe('');
  });
});
it('clears the previous day route even for identical points and ignores an old day response',async()=>{
  vi.useFakeTimers();const pending:{resolve:(route:DrivingRoute)=>void;signal?:AbortSignal;dayId?:string}[]=[];
  const calculate=vi.fn((_points:RoutingPoint[],_strategy:unknown,signal?:AbortSignal,dayId?:string)=>new Promise<DrivingRoute>(resolve=>pending.push({resolve,signal,dayId})));
  const routes=createRouteStore({calculate}),points=seedPlaces.slice(0,2).map(p=>({id:p.id,name:p.name,coordinate:p.coordinate}));
  const result=(id:string):DrivingRoute=>({id,dayId:'day-1',strategy:'recommended',segments:[],complete:true,totalDistanceMeters:10,totalDurationSeconds:20,coordinateSystem:'WGS84',updatedAt:'2026-12-10',provider:'amap'});
  routes.getState().sync(points,'day-1');await vi.advanceTimersByTimeAsync(650);pending[0].resolve(result('first'));await vi.advanceTimersByTimeAsync(0);
  routes.getState().retry();await vi.advanceTimersByTimeAsync(650);routes.getState().sync(points,'day-2');expect(routes.getState().route).toBeNull();expect(pending[1].signal?.aborted).toBe(true);await vi.advanceTimersByTimeAsync(650);
  pending[2].resolve(result('second'));await vi.advanceTimersByTimeAsync(0);pending[1].resolve(result('stale'));await vi.advanceTimersByTimeAsync(0);
  expect(routes.getState().route).toMatchObject({id:'second',dayId:'day-2'});expect(pending[2].dayId).toBe('day-2');routes.getState().sync([],'day-3');expect(routes.getState().route).toBeNull();
});
