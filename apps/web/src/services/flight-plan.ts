import type {PlanDay,RoutingPoint,DrivingRoute} from '@travelmap/shared-types';
import {routeDistance} from '../../../../packages/geo-utils/src/route-plan';
import {dayDate} from './trip-days';
import {cityCode,quoteId,type Quote} from './flights';
import coordinates from './airport-coordinates.json';
import names from './airports.json';

export type Position=[number,number];
export type Airport=RoutingPoint & {code:string;position:Position};
export const airportGroups:Record<string,string[]>={sha:['sha','pvg'],bjs:['pek','pkx'],ctu:['ctu','tfu']};
export function airport(code:string):Airport|null{
  if(!Object.hasOwn(coordinates,code))return null;
  const [longitude,latitude]=coordinates[code as keyof typeof coordinates];
  return {code,position:[longitude,latitude],name:names[code as keyof typeof names][0].replace('/','')+'机场',
    id:'airport-'+code,coordinate:{longitude,latitude,coordinateSystem:'WGS84'}};
}
export function resolveAirport(code:string,label:string){
  const options=airportGroups[cityCode(code)];
  if(!options)return airport(code);
  const matches=options.filter(i=>label.includes(names[i as keyof typeof names][0].split('/')[1])||label.toUpperCase().includes(i.toUpperCase()));
  if(matches.length===1)return airport(matches[0]);
  return code===cityCode(code)?null:airport(code.split('-')[0]);
}
export function flightArc(a:Position,b:Position):Position[]{
  const [x,y]=a,dx=b[0]-x,dy=b[1]-y;
  return Array.from({length:65},(_,i)=>{
    const t=i/64,bend=.48*t*(1-t);
    return i===0?a:i===64?b:[x+t*dx-bend*dy,y+t*dy+bend*dx];
  });
}
export const minutes=(hhmm:string)=>Number(hhmm.slice(0,2))*60+Number(hhmm.slice(3));
export function clock(value:number){
  const day=Math.floor(value/1440),v=value-day*1440;
  return (day===0?'':day===1?'次日 ':day===-1?'前日 ':day+'天 ')+
    String(Math.floor(v/60)).padStart(2,'0')+':'+String(v%60).padStart(2,'0');
}
export interface FlightLeg {
  id:string;row:Quote;from:Airport|null;to:Airport|null;departureDay?:string;arrivalDay?:string;arrivalDate:string;
  geometry:Position[];
}
export interface Connection {
  dayId:string; dateId:string; kind:'pickup'|'dropoff';leg:FlightLeg;airport:Airport;terminal:string;
  points:RoutingPoint[];time:number;
}
export type PlanInput={days:PlanDay[];startDate:string;flights:Quote[]};
export function flightPlan(plan:PlanInput,inputs:{dayId:string;points:RoutingPoint[]}[]){
  const dates=new Map(plan.days.map((d,i)=>[dayDate(plan.startDate,i),d.id]));
  const legs:FlightLeg[]=plan.flights.map(row=>{
    const from=resolveAirport(row.origin,row.from),to=resolveAirport(row.destination,row.to);
    const arrivalDate=dayDate(row.date,row.overnight?1:0);
    return {id:quoteId(row),row,from,to,departureDay:dates.get(row.date),arrivalDay:dates.get(arrivalDate),arrivalDate,
      geometry:from&&to?flightArc(from.position,to.position):[]};
  });
  const links:Connection[]=[];
  for(const leg of legs){
    for(const kind of ['pickup','dropoff'] as const){
      const pickup=kind==='pickup',dateId=pickup?leg.arrivalDay:leg.departureDay;
      const group=inputs.find(d=>d.dayId===dateId);
      const point=pickup?group?.points[0]:group?.points.at(-1);
      const port=pickup?leg.to:leg.from,other=pickup?leg.from:leg.to;
      if(!dateId||!point||!port)continue;
      const distance=routeDistance(point.coordinate,port.coordinate);
      // A stop on the other end of a flight isn't an airport transfer.
      if(distance>500000||distance<100||(other&&distance>=routeDistance(point.coordinate,other.coordinate)))continue;
      const terminal=(pickup?leg.row.to:leg.row.from).match(/T\d[A-Z]?/i)?.[0]?.toUpperCase()??'';
      const time=minutes(pickup?leg.row.arrive:leg.row.depart);
      const station={id:port.id,name:port.name+terminal,coordinate:port.coordinate};
      links.push({dayId:[kind,port.code,terminal,leg.id].join('-'),dateId,kind,leg,airport:port,terminal,time,
        points:pickup?[station,point]:[point,station]});
    }
  }
  const order=new Map(plan.days.map((d,i)=>[d.id,i]));
  links.sort((a,b)=>order.get(a.dateId)!-order.get(b.dateId)!||a.time-b.time);
  return {legs,links};
}
export const defaultTiming={start:'09:00',pickup:60,stay:60,lead:120};
export type Timing=typeof defaultTiming;
export function validTiming(value:unknown):Timing|undefined{
  const v=value as Timing;
  if(!v||typeof v.start!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(v.start)||
    ![v.pickup,v.stay,v.lead].every(n=>Number.isInteger(n)&&n>=0&&n<=720))return undefined;
  return {start:v.start,pickup:v.pickup,stay:v.stay,lead:v.lead};
}
export function estimateDay(t:Timing,visits:number,roadMinutes:number|null,
    arrival?:{time:number;drive:number|null},departure?:{time:number;drive:number|null}){
  const start=arrival?arrival.drive===null?null:arrival.time+t.pickup+arrival.drive:minutes(t.start);
  const end=start===null||roadMinutes===null?null:start+roadMinutes+t.stay*visits;
  const latest=departure&&departure.drive!==null?departure.time-t.lead-departure.drive:null;
  return {start,end,latest,slack:end!==null&&latest!==null?latest-end:null};
}
export function driveMinutes(route?:DrivingRoute|null){
  return route?.complete?Math.ceil(route.totalDurationSeconds/60):null;
}
