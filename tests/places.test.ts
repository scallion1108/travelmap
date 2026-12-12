import {useFavoritesStore} from '../apps/web/src/stores/favorites-store';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { seedPlaces, distanceKm, LocalPlaceProvider, withCatalogImage } from '../apps/web/src/services/places';
import { restoreSaved, usePlacesStore, STORAGE_KEY } from '../apps/web/src/stores/places-store';
beforeEach(()=>{useFavoritesStore.setState({places:[],error:'',message:''});
  const values=new Map<string,string>();
  vi.stubGlobal('localStorage',{getItem:(k:string)=>values.get(k)??null,setItem:(k:string,v:string)=>values.set(k,v)});
  usePlacesStore.setState({days:[{id:'day-1'}],activeDayId:'day-1',startDate:'',favorites:[],stops:[],customPlaces:[],onlinePlaces:[],selectedId:null,focusId:null,temporarySelection:null,storageError:false});
});
describe('verified places and local discovery',()=>{
  it('keeps source revision and valid real coordinates for every seed',()=>{
    expect(seedPlaces).toHaveLength(62);expect(new Set(seedPlaces.map(p=>p.id)).size).toBe(seedPlaces.length);
    expect(new Set(seedPlaces.map(p=>p.sourceId)).size).toBe(seedPlaces.length);
    for(const p of seedPlaces){expect(p.sourceId).toMatch(/^Q\d+$|^(node|way|relation)\/\d+$/);if(p.source==='Wikidata')expect(p.sourceRevision).toBeGreaterThan(0);expect(p.coordinate.coordinateSystem).toBe('WGS84');expect(p.coordinate.longitude).toBeGreaterThan(85);expect(p.coordinate.longitude).toBeLessThan(110);expect(p.coordinate.latitude).toBeGreaterThan(20);expect(p.coordinate.latitude).toBeLessThan(35);}
  });
  it('fills old saved photos without mutating names, coordinates or custom records',()=>{
    const seed=seedPlaces.find(p=>p.id==='huanglong')!;
    const old={...seed,name:'原有名称',image:null,coordinate:{...seed.coordinate,latitude:32.75}};
    expect(withCatalogImage(old)).toEqual({...old,image:seed.image});expect(old.image).toBeNull();
    const custom={...old,source:'user'};expect(withCatalogImage(custom)).toBe(custom);
  });
  it('searches the local catalog and sorts nearby points by geodesic distance',()=>{
    const provider=new LocalPlaceProvider(seedPlaces),meili=provider.getPlaceDetail('meili')!;
    expect(provider.searchPlaces('梅里').map(p=>p.id)).toEqual(['meili']);
    expect(provider.searchPlaces('不存在的景点')).toEqual([]);
    expect(distanceKm(meili.coordinate,meili.coordinate)).toBe(0);
    const nearby=provider.nearby(meili.coordinate,'meili');expect(nearby.every(p=>p.place.id!=='meili'&&p.distance<=200)).toBe(true);
    expect(nearby.map(p=>p.distance)).toEqual(nearby.map(p=>p.distance).sort((a,b)=>a-b));
  });
});
describe('trip draft and favorites',()=>{
  it('prevents duplicate destinations and persists the reordered sequence',()=>{
    const s=usePlacesStore.getState();s.addStop('meili');s.addStop('lijiang');s.addStop('meili');s.moveStop('lijiang',0);
    expect(usePlacesStore.getState().stops.map(s=>s.placeId)).toEqual(['lijiang','meili']);
    expect(restoreSaved(JSON.parse(localStorage.getItem(STORAGE_KEY)!)).stops.map(s=>s.placeId)).toEqual(['lijiang','meili']);
    s.removeStop('lijiang');expect(usePlacesStore.getState().stops.map(s=>s.placeId)).toEqual(['meili']);
    s.toggleFavorite('meili');expect(usePlacesStore.getState().favorites).toEqual(['meili']);s.toggleFavorite('meili');expect(usePlacesStore.getState().favorites).toEqual([]);
  });
  it('creates a lodging point at exactly the user-selected coordinate',()=>{
    const point={longitude:100.2,latitude:27.3,coordinateSystem:'WGS84' as const};
    usePlacesStore.getState().addCustom(' 湖边住宿 ',point,'lodging');
    const state=usePlacesStore.getState();expect(state.customPlaces[0]).toMatchObject({name:'湖边住宿',coordinate:point,category:'hotel',source:'user'});expect(state.stops[0].role).toBe('lodging');
  });
  it('ignores invalid restored data and gives an explicit storage failure state',()=>{
    expect(restoreSaved({favorites:['missing','meili','meili'],stops:[{placeId:'missing',role:'visit'},{placeId:'meili',role:'invalid'}],customPlaces:[null,{id:'custom-invalid'}]})).toMatchObject({days:[{id:'day-1'}],activeDayId:'day-1',startDate:'',favorites:['meili'],stops:[],customPlaces:[],onlinePlaces:[]});
    vi.stubGlobal('localStorage',{setItem:()=>{throw new Error('quota');}});usePlacesStore.getState().toggleFavorite('meili');expect(useFavoritesStore.getState().error).toContain('未保存');
  });
  it('renames only the chosen custom ID, validates names and persists linked references',()=>{
    const s=usePlacesStore.getState(),point=seedPlaces[0].coordinate;
    s.addCustom('同名地点',point,'visit');s.addCustom('同名地点',point,'lodging');
    const [first,second]=usePlacesStore.getState().customPlaces;
    s.toggleFavorite(first.id);s.select(first.id,true);
    expect(s.renameCustom(first.id,'   ')).toBe(false);expect(s.renameCustom(first.id,'长'.repeat(81))).toBe(false);expect(s.renameCustom('meili','改名')).toBe(false);
    expect(s.renameCustom(first.id,'  山间住宿与观景点  ')).toBe(true);
    const state=usePlacesStore.getState(),saved=restoreSaved(JSON.parse(localStorage.getItem(STORAGE_KEY)!));
    expect(state.customPlaces[0]).toMatchObject({id:first.id,name:'山间住宿与观景点',coordinate:point});expect(state.customPlaces[1]).toEqual(second);
    expect(state.selectedId).toBe(first.id);expect(state.stops.map(stop=>stop.placeId)).toEqual([first.id,second.id]);expect(saved.customPlaces).toEqual(state.customPlaces);expect(saved.favorites).toEqual([first.id]);
  });
  it('deletes custom points and all their references without touching scenic or other custom points',()=>{
    const s=usePlacesStore.getState();s.addCustom('删除点',seedPlaces[0].coordinate,'visit');s.addCustom('保留点',seedPlaces[1].coordinate,'waypoint');
    const [first,second]=usePlacesStore.getState().customPlaces;
    s.addStop('meili');s.toggleFavorite(first.id);s.toggleFavorite('meili');s.select(first.id,true);
    s.deleteCustom('meili');expect(usePlacesStore.getState().stops.some(stop=>stop.placeId==='meili')).toBe(true);
    s.deleteCustom(first.id);
    const state=usePlacesStore.getState(),saved=restoreSaved(JSON.parse(localStorage.getItem(STORAGE_KEY)!));
    expect(state.customPlaces).toEqual([second]);expect(state.stops.map(stop=>stop.placeId)).toEqual([second.id,'meili']);expect(state.favorites).toEqual(['meili']);expect(state.selectedId).toBeNull();expect(state.focusId).toBeNull();expect(saved.customPlaces).toEqual([second]);expect(saved.stops).toEqual(state.stops);
  });
});
