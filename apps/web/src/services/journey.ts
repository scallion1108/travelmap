import type {PlanDay,PlanStop,Place,RoutingPoint,Rental,Stay,DrivingRoute} from '@travelmap/shared-types';
import {stopDay,stopsForDay} from './trip-days';
import {defaultTiming,minutes,type FlightLeg} from './flight-plan';

type Trip={days:PlanDay[];stops:PlanStop[]};
const cost=(v:number)=>Number.isFinite(v)&&v>=0&&v<=999999;
const hour=(s:string)=>typeof s==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(s);
export function readStay(s?:Stay):Stay|undefined{
  if(s&&typeof s.bookingId==='string'&&/^[\w-]{1,80}$/.test(s.bookingId)&&Number.isInteger(s.rooms)&&s.rooms>=1&&s.rooms<=99&&cost(s.rate))
    return {bookingId:s.bookingId,rooms:s.rooms,rate:s.rate,...(s.nightCents!=null&&Number.isSafeInteger(s.nightCents)&&s.nightCents>=0&&s.nightCents<=99999900?{nightCents:s.nightCents}:{})};
}
export function readRental(r:Rental|undefined,days:PlanDay[],i:number):Rental|undefined{
  if(!r||!hour(r.pickup)||!hour(r.dropoff)||!cost(r.rate)||!cost(r.fee)||
    ![r.from,r.to].every(v=>typeof v==='string'&&v.trim()&&v.length<=100))return;
  const end=days.findIndex(d=>d.id===r.endDayId);
  if(i<0||end<i||end===i&&r.dropoff<=r.pickup)return;
  return {endDayId:r.endDayId,pickup:r.pickup,dropoff:r.dropoff,from:r.from.trim(),to:r.to.trim(),rate:r.rate,fee:r.fee};
}
export function rentalPlan(days:PlanDay[]){
  const first=days.findIndex(d=>d.rental);
  const r=readRental(days[first]?.rental,days,first);
  if(!r)return;
  const last=days.findIndex(d=>d.id===r.endDayId);
  return {...r,first,last,count:Math.ceil(((last-first)*1440+minutes(r.dropoff)-minutes(r.pickup))/1440)};
}
export function routeStops(p:Trip,id:string){
  const index=p.days.findIndex(d=>d.id===id);
  const today=stopsForDay(p.stops,id);
  const previous=index>0?stopsForDay(p.stops,p.days[index-1].id).at(-1):undefined;
  // Older plans used lodging as a label only. Keep their road caches until an overnight stay is set.
  const start=previous?.role==='lodging'&&(previous.stay||previous.carryOver)&&today.length&&previous.placeId!==today[0].placeId?previous:undefined;
  return start?[{...start,carried:true},...today]:today;
}
export function roadPoints(p:Trip,places:Place[],id:string):RoutingPoint[]{
  const stops=routeStops(p,id);
  return stops.flatMap((s,i)=>{
    const place=places.find(t=>t.id===s.placeId);
    if(!place)return [];
    // A round trip to the same hotel needs distinct routing IDs, not a second saved POI.
    const key=i===0&&stops.slice(1).some(t=>t.placeId===s.placeId)?'overnight-'+id:place.id;
    return [{id:key,name:place.name,coordinate:place.coordinate}];
  });
}
export function bookStay(p:Trip,placeId:string,first:number,until:number,{totalCents,...stay}:Stay & {totalCents?:number}){
  const days=p.days.slice(first,until),ids=new Set(days.map(d=>d.id));
  const retained=p.stops.filter(s=>s.stay?.bookingId!==stay.bookingId&&
    !(ids.has(stopDay(s))&&(s.role==='lodging'||s.placeId===placeId)));
  // Divide whole-stay prices in cents, assigning any remainder to the first nights.
  return [...retained,...days.map((d,i)=>({placeId,dayId:d.id,role:'lodging' as const,carryOver:true,
    stay:totalCents==null?stay:{...stay,nightCents:Math.floor(totalCents/days.length)+Number(i<totalCents%days.length)}}))];
}
export function visitTime(stop:PlanStop,day:PlanDay){
  if(stop.role==='lodging')return 0;
  return stop.visitMinutes??(stop.role==='visit'?day.flightTiming?.stay??defaultTiming.stay:0);
}
export function rentalWarnings(days:PlanDay[],legs:FlightLeg[]){
  const r=rentalPlan(days);
  if(!r)return [];
  const notes:string[]=[];
  const first=days[r.first],last=days[r.last];
  for(const l of legs){
    if(l.arrivalDay===first.id&&minutes(l.row.arrive)+(first.flightTiming??defaultTiming).pickup>minutes(r.pickup)&&
       !(first===last&&minutes(l.row.depart)>=minutes(r.dropoff)))notes.push(l.row.number+' 落地后取车时间不足');
    if(l.departureDay===last.id&&minutes(l.row.depart)-(last.flightTiming??defaultTiming).lead<minutes(r.dropoff)&&
       !(first===last&&minutes(l.row.arrive)<=minutes(r.pickup)&&!l.row.overnight))notes.push(l.row.number+' 还车后赶机时间不足');
  }
  return notes;
}
type Event={title:string;time:number|null;detail?:string;warning?:boolean};
type Transfer={time:number;drive:number|null};
export function timeline(p:Trip,day:PlanDay,names:Map<string,string>,route:DrivingRoute|null,legs:FlightLeg[],pickup?:Transfer,dropoff?:Transfer,ambiguous=false){
  const timing=day.flightTiming??defaultTiming,items:Event[]=[],stops=routeStops(p,day.id);
  const rental=rentalPlan(p.days),index=p.days.indexOf(day);
  const pick=rental?.first===index?rental:undefined,back=rental?.last===index?rental:undefined;
  const start=pick?minutes(pick.pickup):pickup?pickup.time+timing.pickup:minutes(timing.start);
  let cursor:number|null=ambiguous||pickup?.drive===null?null:start+(pickup?.drive??0);
  for(const l of legs){
    if(l.departureDay===day.id)items.push({title:l.row.number+' 起飞',time:minutes(l.row.depart),detail:l.row.from||l.from?.name});
    if(l.arrivalDay===day.id)items.push({title:l.row.number+' 到达',time:minutes(l.row.arrive),detail:l.row.to||l.to?.name});
  }
  if(pick||pickup)items.push({title:pick?'取车':'离开机场',time:start,detail:pick?.from});
  if(pickup)items.push({title:'机场至首站',time:start,detail:pickup.drive===null?'车程待定':pickup.drive+' 分钟'});
  for(const [i,s] of stops.entries()){
    if(i){
      const segment=route?.segments[i-1];
      const drive=segment?.status==='ready'&&segment.durationSeconds!==null?Math.ceil(segment.durationSeconds/60):null;
      items.push({title:'驾车',time:cursor,detail:drive===null?'车程待定':drive+' 分钟'});
      cursor=cursor===null||drive===null?null:cursor+drive;
    }
    const duration=visitTime(s,day);
    items.push({title:names.get(s.placeId)??'地点',time:cursor,detail:'carried' in s?'从住宿出发':s.role==='lodging'?'入住':s.role==='waypoint'&&!duration?'途经':duration+' 分钟'});
    if(cursor!==null)cursor+=duration;
  }
  if(dropoff&&stops.length)items.push({title:'末站至机场',time:cursor,detail:dropoff.drive===null?'车程待定':dropoff.drive+' 分钟'});
  const end=cursor===null||dropoff?.drive===null?null:cursor+(dropoff?.drive??0);
  if(back)items.push({title:'还车',time:minutes(back.dropoff),detail:back.to,warning:!!stops.length&&end!==null&&end>minutes(back.dropoff)});
  if(dropoff&&end!==null)items.push({title:'预计抵达机场',time:end,warning:end>dropoff.time-timing.lead});
  return items.sort((a,b)=>(a.time??Infinity)-(b.time??Infinity));
}
