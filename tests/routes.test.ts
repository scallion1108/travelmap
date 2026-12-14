import {describe,it,expect,vi,afterEach} from 'vitest';
import {AmapClient} from '../apps/api/src/amap';
import {DrivingService,parseDrivingSegment,validateRouteInput} from '../apps/api/src/driving';
import {createRouteStore} from '../apps/web/src/stores/route-store';
import {routeStrategies,routeInputKey} from '../packages/geo-utils/src/route-plan';
import {wgs84ToGcj02Approx} from '../packages/geo-utils/src/gcj02';
import type {RoutingPoint,DrivingRoute} from '../packages/shared-types/src';
const points:RoutingPoint[]=[0,1,2].map(i=>({id:`custom-${i}`,name:`地点${i}`,coordinate:{longitude:116.404+i*.01,latitude:39.915,coordinateSystem:'WGS84'}}));
const gcjs=points.map(p=>wgs84ToGcj02Approx(p.coordinate));
const pair=(i:number)=>`${gcjs[i].longitude},${gcjs[i].latitude}`;
const path=(from=0,to=1)=>({status:'1',route:{paths:[{distance:'1000',cost:{duration:'120'},restriction:'0',steps:[{road_name:'测试道路',polyline:`${pair(from)};${pair(from)};${pair(to)}`}]}]}});
const response=(data:unknown)=>new Response(JSON.stringify(data));
function providerMock(){return vi.fn(async(input:RequestInfo|URL)=>{const url=new URL(String(input));if(url.pathname.endsWith('/convert'))return response({status:'1',locations:(url.searchParams.get('locations')!).split('|').map(v=>{const [longitude,latitude]=v.split(',').map(Number),p=wgs84ToGcj02Approx({longitude,latitude,coordinateSystem:'WGS84'});return `${p.longitude},${p.latitude}`;}).join(';')});return response(path());});}
afterEach(()=>vi.useRealTimers());
describe('driving request and geometry',()=>{
  it('keeps zero and fractional route tolls distinct from unavailable fees',()=>{
    for(const tolls of ['0','23.50','',undefined,'-3']){
      const data=path();
      Object.assign(data.route.paths[0].cost,{tolls});
      expect(parseDrivingSegment(data,points[0],points[1]).tollYuan).toBe(tolls==='0'?0:tolls==='23.50'?23.5:undefined);
    }
  });
  it('validates count, unique IDs, numeric WGS84 and supported strategy',()=>{
    expect(validateRouteInput({points,strategy:'recommended'}).points).toHaveLength(3);
    expect(validateRouteInput({points,strategy:'recommended',dayId:'day-two'}).dayId).toBe('day-two');expect(()=>validateRouteInput({points,strategy:'recommended',dayId:'../../bad'})).toThrow();
    for(const value of [{points:points.slice(0,1),strategy:'recommended'},{points:[points[0],points[0]],strategy:'recommended'},{points,strategy:'invented'},{points:[points[0],{...points[1],coordinate:{...points[1].coordinate,coordinateSystem:'GCJ-02'}}],strategy:'recommended'}])expect(()=>validateRouteInput(value)).toThrow();
    expect(Object.fromEntries(Object.entries(routeStrategies).map(([key,v])=>[key,v.amap]))).toEqual({recommended:'32','less-tolls':'36','avoid-highway':'35',highway:'34','avoid-congestion':'33'});
  });
  it('converts real road geometry, removes duplicate vertices, and warns on distant endpoints',()=>{
    const result=parseDrivingSegment(path(),points[0],points[1]);expect(result.geometry).toHaveLength(2);expect(result.geometry[0][0]).toBeCloseTo(points[0].coordinate.longitude,7);expect(result.distanceMeters).toBe(1000);expect(result.durationSeconds).toBe(120);expect(result.warnings).toEqual([]);
    const far={...points[0],coordinate:{...points[0].coordinate,latitude:40}};expect(parseDrivingSegment(path(),far,points[1]).warnings[0]).toContain('未直达选点');
    expect(()=>parseDrivingSegment({route:{paths:[]}},points[0],points[1])).toThrow();expect(()=>parseDrivingSegment({route:{paths:[{distance:'',cost:{duration:'10'}}]}},points[0],points[1])).toThrow();
  });
  it('uses v5 strategy/show_fields and sums each ordered segment exactly once, caching unchanged segments',async()=>{
    const fetcher=providerMock(),service=new DrivingService(new AmapClient(()=>'test-only',fetcher));
    const route=await service.calculate(points,'avoid-highway');expect(route.segments.map(s=>s.id)).toEqual(['custom-0>custom-1','custom-1>custom-2']);expect(route.totalDistanceMeters).toBe(2000);expect(route.totalDurationSeconds).toBe(240);expect(fetcher).toHaveBeenCalledTimes(3);
    const url=new URL(String(fetcher.mock.calls[1][0]));expect(url.pathname).toBe('/v5/direction/driving');expect(url.searchParams.get('strategy')).toBe('35');expect(url.searchParams.get('show_fields')).toBe('cost,polyline');
    expect((await service.calculate(points,'avoid-highway',undefined,'day-two')).dayId).toBe('day-two');expect(fetcher).toHaveBeenCalledTimes(3);
    await service.calculate([...points].reverse(),'avoid-highway');expect(fetcher).toHaveBeenCalledTimes(6);
  });
  it('marks an unreachable segment without geometry or invented totals',async()=>{
    const fetcher=providerMock();let driving=0;const original=fetcher.getMockImplementation()!;
    fetcher.mockImplementation(async input=>{if(String(input).includes('/direction/')&&++driving===2)return response({status:'0',infocode:'20801'});return original(input);});
    const route=await new DrivingService(new AmapClient(()=>'test-only',fetcher)).calculate(points,'recommended');expect(route.complete).toBe(false);expect(route.totalDistanceMeters).toBe(1000);expect(route.segments[1]).toMatchObject({status:'unavailable',geometry:[],distanceMeters:null,durationSeconds:null});
  });
  it('does not disguise authorization failures as unreachable roads',async()=>{
    const fetcher=providerMock();const original=fetcher.getMockImplementation()!;fetcher.mockImplementation(async input=>String(input).includes('/direction/')?response({status:'0',infocode:'10001'}):original(input));
    await expect(new DrivingService(new AmapClient(()=>'test-only',fetcher)).calculate(points,'recommended')).rejects.toMatchObject({code:'AUTH'});
  });
});
const completed=(id:string):DrivingRoute=>({id,dayId:'day-1',segments:[],complete:true,strategy:'recommended',totalDistanceMeters:0,totalDurationSeconds:0,coordinateSystem:'WGS84',updatedAt:'2026-12-09T00:00:00Z',provider:'amap'});
describe('route lifecycle',()=>{
  it('cancels stale requests, preserves the last good route on failure, and clears with fewer than two points',async()=>{
    vi.useFakeTimers();const pending:{resolve:(route:DrivingRoute)=>void;reject:(error:Error)=>void;signal?:AbortSignal}[]=[];
    const calculate=vi.fn((_points:RoutingPoint[],_strategy:unknown,signal?:AbortSignal)=>new Promise<DrivingRoute>((resolve,reject)=>pending.push({resolve,reject,signal})));
    const store=createRouteStore({calculate});store.getState().sync(points);await vi.advanceTimersByTimeAsync(650);
    store.getState().sync([...points].reverse());expect(pending[0].signal?.aborted).toBe(true);await vi.advanceTimersByTimeAsync(650);
    pending[1].resolve(completed('new'));await vi.advanceTimersByTimeAsync(0);pending[0].resolve(completed('old'));await vi.advanceTimersByTimeAsync(0);expect(store.getState().route?.id).toBe('new');
    store.getState().setStrategy('less-tolls');expect(store.getState().status).toBe('loading');expect(store.getState().route?.id).toBe('new');await vi.advanceTimersByTimeAsync(650);pending[2].reject(new Error('quota'));await vi.advanceTimersByTimeAsync(0);expect(store.getState()).toMatchObject({status:'error',error:'quota',route:{id:'new'}});
    store.getState().sync(points.slice(0,1));expect(store.getState()).toMatchObject({status:'idle',route:null});
  });
  it('debounces sequence changes and does not request again for rename alone',async()=>{
    vi.useFakeTimers();const calculate=vi.fn(async()=>completed('result')),store=createRouteStore({calculate});
    store.getState().sync(points);store.getState().sync([...points].reverse());await vi.advanceTimersByTimeAsync(650);expect(calculate).toHaveBeenCalledTimes(1);
    const renamed=[...points].reverse().map(p=>({...p,name:'新名字'}));expect(routeInputKey(renamed,'recommended')).toBe(routeInputKey([...points].reverse(),'recommended'));store.getState().sync(renamed);await vi.advanceTimersByTimeAsync(700);expect(calculate).toHaveBeenCalledTimes(1);
    store.getState().sync([]);
  });
});
