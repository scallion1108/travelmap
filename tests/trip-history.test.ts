import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {seedPlaces} from '../apps/web/src/services/places';
import {usePlacesStore,restoreSaved,STORAGE_KEY} from '../apps/web/src/stores/places-store';
import {useFavoritesStore} from '../apps/web/src/stores/favorites-store';
import {useTripHistory} from '../apps/web/src/stores/trip-history';
import {useRouteStore} from '../apps/web/src/stores/route-store';
import {onlinePlaces} from '../apps/web/src/services/online-places';
import {pointName} from '../apps/web/src/services/point-name';
import {visitTime,routeStops} from '../apps/web/src/services/journey';
import type {ReverseGeocodeResult} from '@travelmap/shared-types';

const p=usePlacesStore.getState;
const h=useTripHistory.getState;
const [first,second]=seedPlaces;
beforeEach(()=>{
  const storage=new Map<string,string>();
  vi.stubGlobal('localStorage',{getItem:(k:string)=>storage.get(k)??null,setItem:(k:string,v:string)=>storage.set(k,v)});
  useFavoritesStore.setState({places:[]});
  usePlacesStore.setState({...restoreSaved({tripId:crypto.randomUUID(),tripName:'旅行'}),readOnly:false});
  useTripHistory.setState({edits:[],cursor:0});
});
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();});

it('uses nearby names or short addresses and disambiguates duplicate suggestions',()=>{
  const result:ReverseGeocodeResult={coordinate:first.coordinate,address:'四川省甘孜藏族自治州康定市塔公镇',
    nearby:[],provider:'amap',updatedAt:'2027-01-01'};
  expect(pointName(result,[])).toBe('塔公镇');
  result.nearby.push({name:'观景台',address:''});
  expect(pointName(result,[{...first,name:'观景台'},{...second,name:'观景台 2'}])).toBe('观景台 3');
  expect(pointName(undefined,[])).toBe('自定义地点');
});

it('moves a stop with its dwell time, protects repeated visits and handles overnight routing',()=>{
  const day=p().activeDayId;
  p().addStop(first.id);
  p().setStopRole(first.id,'waypoint');
  p().setVisitMinutes(day,first.id,45);
  expect(visitTime(restoreSaved(p()).stops[0],p().days[0])).toBe(45);
  p().addDay();
  const next=p().activeDayId;
  p().addStop(first.id);
  p().moveStopToDay(first.id,day,true);
  expect(p().activeDayId).toBe(next);
  p().removeStop(first.id);
  p().addStop(second.id);
  p().selectDay(day);
  p().setStopRole(first.id,'lodging');
  expect(routeStops(p(),next)[0]).toMatchObject({placeId:first.id,carried:true});
  h().undo();
  expect(routeStops(p(),next)[0].placeId).toBe(second.id);
  p().moveStopToDay(first.id,next,true);
  expect(p().activeDayId).toBe(next);
  expect(p().stops.at(-1)).toMatchObject({placeId:first.id,visitMinutes:45,role:'waypoint'});
});

it('ignores out-of-order reverse responses and undoes each drop as one edit',async()=>{
  const resolvers:((r:ReverseGeocodeResult)=>void)[]=[];
  vi.spyOn(onlinePlaces,'reverseGeocode').mockImplementation(()=>new Promise(resolve=>resolvers.push(resolve)));
  p().addCustom('我的营地',first.coordinate,'visit');
  const id=p().customPlaces[0].id;
  p().toggleFavorite(id);
  p().relocateCustom(id,second.coordinate);
  const coordinate={...second.coordinate,longitude:second.coordinate.longitude+.01};
  p().relocateCustom(id,coordinate);
  p().renameCustom(id,'山顶');
  const result:ReverseGeocodeResult={coordinate,address:'最新地址',nearby:[],provider:'amap',updatedAt:'2027-01-01'};
  resolvers[1](result);
  resolvers[0]({...result,address:'早期地址'});
  await Promise.resolve();
  expect(h().edits).toHaveLength(4);
  expect(p().customPlaces[0]).toMatchObject({id,coordinate,address:'最新地址',name:'山顶'});
  h().undo();
  expect(p().customPlaces[0]).toMatchObject({name:'我的营地',address:'最新地址'});
  h().undo();
  expect(p().customPlaces[0].coordinate).toEqual(second.coordinate);
  h().redo();
  expect(useFavoritesStore.getState().places[0].place).toMatchObject({id,coordinate,address:'最新地址'});
});

it('blocks map edits of booked stays, catalog coordinates and read-only plans',()=>{
  const reverse=vi.spyOn(onlinePlaces,'reverseGeocode');
  p().addCustom('住宿',first.coordinate,'lodging');
  const place=p().customPlaces[0];
  p().bookHotel(place,0,1,{bookingId:'stay',rooms:1,rate:120});
  p().relocateCustom(place.id,second.coordinate);
  p().relocateCustom(first.id,second.coordinate);
  p().setStopRole(place.id,'visit');
  expect(p().stops[0].stay?.rate).toBe(120);
  p().cancelHotel('stay');
  usePlacesStore.setState({readOnly:true});
  p().relocateCustom(place.id,second.coordinate);
  expect(reverse).not.toHaveBeenCalled();
  expect(p().customPlaces[0]).toEqual(place);
});

it('limits edit history, ignores view changes, and discards redo after a new edit',()=>{
  for(let n=1;n<=35;n++)p().renameTrip('旅行'+n);
  expect(h().edits).toHaveLength(30);
  h().go(0);
  expect(p().tripName).toBe('旅行5');
  p().setOverview();
  p().selectDay(p().days[0].id);
  p().toggleFavorite(first.id);
  expect(h().cursor).toBe(0);
  h().go(24);
  expect(p().tripName).toBe('旅行29');
  p().setStartDate('2027-01-02');
  h().redo();
  expect(h().edits).toHaveLength(25);
  expect(p().favorites).toContain(first.id);
  expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!)).toMatchObject({tripName:'旅行29',startDate:'2027-01-02'});
});

it('restores stable day and stop IDs across moves, day deletion and multi-step redo',()=>{
  const day1=p().activeDayId;
  p().addStop(first.id);p().addDay();
  const day2=p().activeDayId;
  p().addStop(second.id);
  p().moveStopToDay(second.id,day1);
  p().deleteDay(day1);
  expect(p().stops).toHaveLength(0);
  h().undo();
  expect(p().stops.map(s=>s.dayId)).toEqual([day1,day1]);
  h().undo();
  expect(p().stops.map(s=>s.dayId)).toEqual([day1,day2]);
  h().go(5);
  expect(p().days.map(d=>d.id)).toEqual([day2]);
  expect(p().stops).toEqual([]);
});

it('recovers a custom place with its own favorite and does not overwrite other favorites',()=>{
  p().addCustom('观景台',first.coordinate,'visit');
  const id=p().customPlaces[0].id;
  p().toggleFavorite(id);
  const saved=useFavoritesStore.getState().places[0];
  p().renameCustom(id,'山顶');
  p().deleteCustom(id);
  p().toggleFavorite(second.id);
  h().undo();
  expect(p().stops[0].placeId).toBe(id);
  expect(p().customPlaces[0].name).toBe('山顶');
  h().undo();
  expect(useFavoritesStore.getState().places).toContainEqual(saved);
  h().go(3);
  expect(p().favorites).toEqual([second.id]);
});

it('tracks driving preferences but never writes into previews or another trip',()=>{
  const strategy=useRouteStore.getState().strategy;
  useRouteStore.getState().setStrategy('avoid-highway');
  h().undo();
  expect(useRouteStore.getState().strategy).toBe(strategy);
  p().addStop(first.id);
  usePlacesStore.setState({readOnly:true});
  h().undo();
  expect(p().stops).toHaveLength(1);
  expect(h().edits).toEqual([]);
  usePlacesStore.setState({readOnly:false});
  p().addDay();
  usePlacesStore.setState({tripId:'another'});
  expect(h().edits).toEqual([]);
});
