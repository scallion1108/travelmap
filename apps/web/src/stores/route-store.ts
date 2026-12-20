import {plannerStorage} from '../services/planner-storage';
import {create} from 'zustand';
import type {DrivingRoute,RoutingPoint,RouteStrategy,DailyRouteCache} from '@travelmap/shared-types';
import {MAX_ROUTE_POINTS,routeInputKey,routeStrategies} from '../../../../packages/geo-utils/src/route-plan';
import {OnlineRouteProvider,type DrivingProvider} from '../services/driving-routes';
export interface DailyRouteState {points:RoutingPoint[];inputKey:string;status:'idle'|'loading'|'ready'|'error';route:DrivingRoute|null;error:string}
export interface DayInput {dayId:string;points:RoutingPoint[]}
interface RouteState extends DailyRouteState {
  hydrationRevision:number;tripId:string;dayId:string;strategy:RouteStrategy;dailyRoutes:Record<string,DailyRouteState>;focusRevision:number;
  sync(points:RoutingPoint[],dayId?:string):void;
  syncTrip(tripId:string,days:DayInput[],selectedDayId:string):void;
  hydrate(tripId:string,strategy:RouteStrategy,cache:Record<string,DailyRouteCache>):void;
  setStrategy(strategy:RouteStrategy):void;retry():void;retryAll():void;focus():void;
}
const idle=():DailyRouteState=>({points:[],inputKey:'',status:'idle',route:null,error:''});
function savedStrategy():RouteStrategy{try{const value=plannerStorage.getItem('travelmap-route-strategy');if(value&&Object.hasOwn(routeStrategies,value))return value as RouteStrategy;}catch{}return 'recommended';}
export function createRouteStore(provider:DrivingProvider,initialStrategy:RouteStrategy='recommended'){
  let epoch=0,active=0;const jobs=new Map<string,{version:number;timer?:ReturnType<typeof setTimeout>;controller?:AbortController}>();let queue:(()=>Promise<void>)[]=[];
  let seeds:Record<string,DailyRouteCache>={};
  const stop=(id:string)=>{const job=jobs.get(id);if(job){clearTimeout(job.timer);job.controller?.abort();job.version++;}};
  const reset=()=>{epoch++;for(const id of jobs.keys())stop(id);jobs.clear();queue=[];};
  const pump=()=>{while(active<2&&queue.length){const work=queue.shift()!;active++;void work().finally(()=>{active--;pump();});}};
  return create<RouteState>((set,get)=>{
    const publish=(dayId:string,value:DailyRouteState)=>set(s=>({dailyRoutes:{...s.dailyRoutes,[dayId]:value},...(s.dayId===dayId?value:{})}));
    const schedule=(dayId:string,points:RoutingPoint[],force=false)=>{
      const strategy=get().strategy,inputKey=routeInputKey(points,strategy),old=get().dailyRoutes[dayId];
      if(!force&&old?.inputKey===inputKey){if(old.points!==points)publish(dayId,{...old,points});return;}
      stop(dayId);const job=jobs.get(dayId)??{version:0};jobs.set(dayId,job);const version=++job.version,currentEpoch=epoch;
      const base={points,inputKey,route:old?.route??null,error:''};
      if(points.length<2){publish(dayId,{...base,status:'idle',route:null});return;}
      if(points.length>MAX_ROUTE_POINTS){publish(dayId,{...base,status:'error',error:`单日路线最多支持 ${MAX_ROUTE_POINTS} 个地点，请减少本次路线地点。`});return;}
      const cached=seeds[dayId];delete seeds[dayId];
      if(!force&&cached?.inputKey===inputKey){publish(dayId,{...base,status:'ready',route:cached.route});return;}
      publish(dayId,{...base,status:'loading'});
      job.timer=setTimeout(()=>{queue.push(async()=>{
        if(currentEpoch!==epoch||version!==job.version)return;
        const controller=new AbortController();job.controller=controller;
        try{const route=await provider.calculate(points,strategy,controller.signal,dayId);if(currentEpoch===epoch&&version===job.version&&!controller.signal.aborted)publish(dayId,{...base,status:'ready',route:{...route,dayId}});}
        catch(error){if(currentEpoch===epoch&&version===job.version&&!controller.signal.aborted)publish(dayId,{...base,status:'error',error:error instanceof Error?error.message:'路线查询失败，请重试。'});}
      });pump();},650);
    };
    const syncTrip=(tripId:string,days:DayInput[],selectedDayId:string)=>{
      if(get().tripId!==tripId){reset();seeds={};set({tripId,dailyRoutes:{},...idle()});}
      const ids=new Set(days.map(d=>d.dayId));for(const id of Object.keys(get().dailyRoutes))if(!ids.has(id)){stop(id);jobs.delete(id);const next={...get().dailyRoutes};delete next[id];set({dailyRoutes:next});}
      set({dayId:selectedDayId,...(get().dailyRoutes[selectedDayId]??idle())});
      for(const day of days)schedule(day.dayId,day.points);
    };
    return {...idle(),hydrationRevision:0,tripId:'default',dayId:'day-1',strategy:initialStrategy,dailyRoutes:{},focusRevision:0,
      sync:(points,dayId='day-1')=>syncTrip(get().tripId,[{dayId,points}],dayId),syncTrip,
      hydrate:(tripId,strategy,cache)=>{reset();seeds=cache;set({...idle(),hydrationRevision:get().hydrationRevision+1,tripId,strategy,dailyRoutes:{}});},
      setStrategy:strategy=>{if(!Object.hasOwn(routeStrategies,strategy)||get().strategy===strategy)return;try{plannerStorage.setItem('travelmap-route-strategy',strategy);}catch{}set({strategy});for(const [id,day]of Object.entries(get().dailyRoutes))schedule(id,day.points);},
      retry:()=>schedule(get().dayId,get().points,true),retryAll:()=>{for(const [id,day]of Object.entries(get().dailyRoutes))schedule(id,day.points,true);},focus:()=>set(s=>({focusRevision:s.focusRevision+1})),
    };
  });
}
export const useRouteStore=createRouteStore(new OnlineRouteProvider(),savedStrategy());
export function routeCache(dailyRoutes:Record<string,DailyRouteState>){return Object.fromEntries(Object.entries(dailyRoutes).filter(([,d])=>d.status==='ready'&&d.route).map(([id,d])=>[id,{inputKey:d.inputKey,route:d.route!}]));}
export function routeTotals(days:Record<string,DailyRouteState>){
  const entries=Object.values(days),ready=entries.filter(d=>d.status==='ready'&&d.route),segments=ready.flatMap(d=>d.route!.segments).filter(s=>s.status==='ready');
  return {distance:segments.reduce((n,s)=>n+(s.distanceMeters??0),0),duration:segments.reduce((n,s)=>n+(s.durationSeconds??0),0),segments:segments.length,readyDays:ready.length,complete:entries.every(d=>d.status==='idle'||d.status==='ready'&&d.route?.complete),loading:entries.some(d=>d.status==='loading')};
}
