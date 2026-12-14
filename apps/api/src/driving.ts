import { randomUUID } from 'node:crypto';
import type { Coordinate,DrivingRoute,RouteSegment,RouteStrategy,RoutingPoint } from '../../../packages/shared-types/src/index.ts';
import { gcj02ToWgs84Approx,inGcjBounds } from '../../../packages/geo-utils/src/gcj02.ts';
import { routeStrategies,MAX_ROUTE_POINTS,routeInputKey,routeDistance } from '../../../packages/geo-utils/src/route-plan.ts';
import { AmapClient,ApiError } from './amap.ts';
const record=(v:unknown):Record<string,unknown>=>v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:{};
const numeric=(v:unknown)=>typeof v==='number'||typeof v==='string'&&v.trim()!==''?Number(v):NaN;
function gcj(value:string):Coordinate<'GCJ-02'>{
  const values=value.split(',');if(values.length!==2||values.some(v=>!v.trim()))throw new ApiError(502,'ROUTE_DATA','路线坐标数据无效，请重试。');
  const [longitude,latitude]=values.map(Number);if(!inGcjBounds(longitude,latitude))throw new ApiError(502,'ROUTE_DATA','路线坐标超出支持范围。');return {longitude,latitude,coordinateSystem:'GCJ-02'};
}
export function validateRouteInput(value:unknown):{points:RoutingPoint[];strategy:RouteStrategy;dayId:string}{
  const body=record(value),strategy=body.strategy,dayId=body.dayId??'day-1';
  if(typeof dayId!=='string'||! /^[a-zA-Z0-9-]{1,80}$/.test(dayId))throw new ApiError(400,'DAY','旅行日 ID 无效。');
  if(typeof strategy!=='string'||!Object.hasOwn(routeStrategies,strategy))throw new ApiError(400,'STRATEGY','路线策略无效。');
  if(!Array.isArray(body.points)||body.points.length<2||body.points.length>MAX_ROUTE_POINTS)throw new ApiError(400,'POINTS',`单日路线需要 2–${MAX_ROUTE_POINTS} 个地点。`);
  const ids=new Set<string>();const points=body.points.map(value=>{
    const p=record(value),c=record(p.coordinate);
    if(typeof p.id!=='string'||!p.id||p.id.length>100||ids.has(p.id)||typeof p.name!=='string'||!p.name.trim()||p.name.length>160)throw new ApiError(400,'POINTS','地点 ID 或名称无效，ID 不可重复。');
    ids.add(p.id);
    if(c.coordinateSystem!=='WGS84'||typeof c.longitude!=='number'||typeof c.latitude!=='number'||!Number.isFinite(c.longitude)||!Number.isFinite(c.latitude)||Math.abs(c.longitude)>180||Math.abs(c.latitude)>90)throw new ApiError(400,'COORDINATE','路线仅接受有效 WGS84 坐标。');
    return {id:p.id,name:p.name,coordinate:{longitude:c.longitude,latitude:c.latitude,coordinateSystem:'WGS84' as const}};
  });
  return {points,strategy:strategy as RouteStrategy,dayId};
}
export function parseDrivingSegment(data:Record<string,unknown>,origin:RoutingPoint,destination:RoutingPoint):RouteSegment{
  const paths=record(data.route).paths,path=record(Array.isArray(paths)?paths[0]:null);
  if(!Object.keys(path).length)throw new ApiError(422,'NO_ROUTE','未找到可行驾车道路，请改选入口或停车场。');
  const distance=numeric(path.distance),duration=numeric(record(path.cost).duration);
  const toll=numeric(record(path.cost).tolls);
  if(!Number.isFinite(distance)||distance<0||!Number.isFinite(duration)||duration<0)throw new ApiError(502,'ROUTE_DATA','路线距离或时间缺失，请重试。');
  const geometry:[number,number][]=[],roads:string[]=[];
  if(!Array.isArray(path.steps))throw new ApiError(502,'ROUTE_DATA','路线道路数据缺失，请重试。');
  for(const value of path.steps){
    const step=record(value);if(typeof step.road_name==='string'&&step.road_name&&!roads.includes(step.road_name))roads.push(step.road_name);
    if(typeof step.polyline!=='string'||!step.polyline)throw new ApiError(502,'ROUTE_DATA','路线道路形状缺失，请重试。');
    for(const pair of step.polyline.split(';')){
      const p=gcj02ToWgs84Approx(gcj(pair)),last=geometry.at(-1);
      if(!last||last[0]!==p.longitude||last[1]!==p.latitude)geometry.push([p.longitude,p.latitude]);
    }
  }
  if(geometry.length<2)throw new ApiError(422,'NO_ROUTE','两个选点未形成有效驾车路段，请调整位置。');
  const warnings:string[]=[];
  for(const [label,point,end] of [['起点',origin,geometry[0]],['终点',destination,geometry.at(-1)!]] as const){
    const gap=routeDistance(point.coordinate,{longitude:end[0],latitude:end[1]});
    if(gap>200)warnings.push(`${label}距道路端点约 ${Math.round(gap)} 米；此路线未直达选点，请核实或改选入口/停车场。`);
  }
  if(String(path.restriction)==='1')warnings.push('此路线存在未能规避的限行路段。');
  return {id:`${origin.id}>${destination.id}`,originId:origin.id,destinationId:destination.id,originName:origin.name,destinationName:destination.name,status:'ready',...(Number.isFinite(toll)&&toll>=0?{tollYuan:toll}:{}),distanceMeters:distance,durationSeconds:duration,geometry,roads,warnings,updatedAt:new Date().toISOString()};
}
export class DrivingService {
  private client:AmapClient;private cache=new Map<string,{expires:number;segment:RouteSegment}>();private keyState=false;
  constructor(client:AmapClient){this.client=client;}
  async calculate(points:RoutingPoint[],strategy:RouteStrategy,signal?:AbortSignal,dayId='day-1'):Promise<DrivingRoute>{
    // Validate here too: callers other than HTTP must obey the same limits.
    ({points,strategy,dayId}=validateRouteInput({points,strategy,dayId}));
    if(!this.client.configured()){this.cache.clear();this.keyState=false;throw new ApiError(503,'NOT_CONFIGURED','路线服务尚未配置高德 Web 服务 Key。');}
    if(!this.keyState){this.cache.clear();this.keyState=true;}
    const started=Date.now();
    const missing=points.slice(1).some((p,i)=>{const c=this.cache.get(routeInputKey([points[i],p],strategy));return !c||c.expires<started;});
    let converted:Coordinate<'GCJ-02'>[]=[];
    if(missing){
      const data=await this.client.request('assistant/coordinate/convert',{locations:points.map(p=>`${p.coordinate.longitude.toFixed(6)},${p.coordinate.latitude.toFixed(6)}`).join('|'),coordsys:'gps'},signal);
      if(typeof data.locations!=='string'||data.locations.split(';').length!==points.length)throw new ApiError(502,'CONVERT','路线坐标转换失败，请重试。');
      converted=data.locations.split(';').map(gcj);
    }
    const segments:RouteSegment[]=[];
    for(let i=1;i<points.length;i++){
      if(signal?.aborted)throw new ApiError(499,'CANCELLED','路线查询已取消。');
      const origin=points[i-1],destination=points[i],key=routeInputKey([origin,destination],strategy),cached=this.cache.get(key);
      if(cached&&cached.expires>=started){segments.push({...cached.segment,originName:origin.name,destinationName:destination.name});continue;}
      try{
        if(routeDistance(origin.coordinate,destination.coordinate)<2)throw new ApiError(422,'NO_ROUTE','两个选点几乎重合，无需规划驾车路段。');
        const format=(p:Coordinate)=>`${p.longitude.toFixed(6)},${p.latitude.toFixed(6)}`;
        const params:Record<string,string>={origin:format(converted[i-1]),destination:format(converted[i]),strategy:routeStrategies[strategy].amap,show_fields:'cost,polyline'};
        if(/^amap-[A-Za-z0-9]{5,40}$/.test(origin.id))params.origin_id=origin.id.slice(5);
        if(/^amap-[A-Za-z0-9]{5,40}$/.test(destination.id))params.destination_id=destination.id.slice(5);
        const data=await this.client.request('direction/driving',params,signal,'v5');
        const segment=parseDrivingSegment(data,origin,destination);segments.push(segment);
        if(this.cache.size>=100)this.cache.delete(this.cache.keys().next().value!);this.cache.set(key,{expires:Date.now()+60000,segment});
      }catch(error){
        if(!(error instanceof ApiError)||error.code!=='NO_ROUTE')throw error;
        segments.push({id:`${origin.id}>${destination.id}`,originId:origin.id,destinationId:destination.id,originName:origin.name,destinationName:destination.name,status:'unavailable',distanceMeters:null,durationSeconds:null,geometry:[],roads:[],warnings:[],error:error.message,updatedAt:new Date().toISOString()});
      }
    }
    return {id:randomUUID(),dayId,strategy,segments,complete:segments.every(s=>s.status==='ready'),totalDistanceMeters:segments.reduce((sum,s)=>sum+(s.distanceMeters??0),0),totalDurationSeconds:segments.reduce((sum,s)=>sum+(s.durationSeconds??0),0),coordinateSystem:'WGS84',provider:'amap',updatedAt:new Date().toISOString()};
  }
}
