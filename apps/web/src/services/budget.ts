import {rentalPlan} from './journey';
import type {PlanDay,PlanStop,DrivingRoute} from '@travelmap/shared-types';
import type {Quote} from './flights';
import {dayDate,stopsForDay} from './trip-days';

export type ExtraCost={id:string;dayId:string;name:string;price:number;perPerson:boolean};
export type Budget={
  people:number;limit:number;rental:number;rentalDays:number|null;room:number;nights:number|null;
  meals:number;fuelRate:number;fuelPrice:number;includeTransfers:boolean;
  tickets:Record<string,number>;tolls:Record<string,number>;extras:ExtraCost[];
};
export const defaultBudget:Budget={
  people:1,limit:0,rental:0,rentalDays:null,room:0,nights:null,meals:0,
  fuelRate:8,fuelPrice:0,includeTransfers:true,tickets:{},tolls:{},extras:[]
};
export const maxPrice=9999999;
const amount=(v:unknown,max=maxPrice)=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=max?Math.round(v*100)/100:0;
const count=(v:unknown,max:number)=>typeof v==='number'&&Number.isInteger(v)&&v>=0?Math.min(v,max):null;
export function normalizeBudget(value:unknown,days:PlanDay[],stops:PlanStop[]):Budget|null{
  if(!value||typeof value!=='object'||Array.isArray(value))return null;
  const b=value as Partial<Budget>,dayIds=new Set(days.map(d=>d.id));
  const only=(source:unknown,ids:Set<string>)=>Object.fromEntries(Object.entries(source&&typeof source==='object'?source:{})
    .filter(([key,v])=>ids.has(key)&&Number.isFinite(v)&&v>=0&&v<=maxPrice)
    .map(([key,v])=>[key,amount(v)]));
  const extras:ExtraCost[]=[],seen=new Set<string>();
  if(Array.isArray(b.extras))for(const e of b.extras){
    if(!e||typeof e.id!=='string'||!/^[\w-]{1,80}$/.test(e.id)||seen.has(e.id)||!dayIds.has(e.dayId))continue;
    seen.add(e.id);
    extras.push({id:e.id,dayId:e.dayId,name:typeof e.name==='string'?e.name.trim().slice(0,40):'',price:amount(e.price),perPerson:e.perPerson===true});
    if(extras.length>=100)break;
  }
  return {people:count(b.people,99)||1,limit:amount(b.limit),rental:amount(b.rental),rentalDays:count(b.rentalDays,days.length),
    room:amount(b.room),nights:count(b.nights,days.length),meals:amount(b.meals),fuelRate:amount(b.fuelRate??8,100),
    fuelPrice:amount(b.fuelPrice,100),includeTransfers:b.includeTransfers!==false,
    tickets:only(b.tickets,new Set(stops.filter(s=>s.role==='visit').map(s=>s.placeId))),tolls:only(b.tolls,dayIds),extras};
}

export const categories=[
  ['flight','机票','#6551a9'],['rental','租车','#2c77bc'],['fuel','油费','#42a7a3'],['toll','过路费','#c19735'],
  ['room','住宿','#15715e'],['ticket','门票','#e07a3e'],['meals','餐饮','#bd5372'],['extra','其他','#778494']
] as const;
type Category=typeof categories[number][0];
type Line={kind:Category;name:string;total:number;perPerson:boolean};
type DayCost={id:string;label:string;date:string;lines:Line[];total:number;meters:number;autoToll:number;missingRoad:boolean;missingToll:boolean};
type Plan={days:PlanDay[];stops:PlanStop[];startDate:string;flights:Quote[]};
type Road=Pick<DrivingRoute,'complete'|'segments'>;
export type BudgetRoads=Map<string,(Road|null)[]>;
const cents=(yuan:number)=>Math.round(yuan*100);
export const money=(value:number)=>'¥'+(value/100).toLocaleString('zh-CN',{minimumFractionDigits:value%100?2:0,maximumFractionDigits:2});
const emptyDay=(id:string,label:string,date:string):DayCost=>({
  id,label,date,lines:[],total:0,meters:0,autoToll:0,missingRoad:false,missingToll:false
});

// Amounts in the calculated summary are integer fen, with fuel rounded once per day.
export function estimateBudget(plan:Plan,b:Budget,roads:BudgetRoads,names:Map<string,string>){
  const rental=rentalPlan(plan.days),hasStays=plan.stops.some(s=>s.stay);
  const days=plan.days.map((d,i)=>emptyDay(d.id,'第 '+(i+1)+' 天',dayDate(plan.startDate,i)));
  const unmatched=emptyDay('','未关联旅行日的机票','');
  const totals:Record<Category,number>={flight:0,rental:0,fuel:0,toll:0,room:0,ticket:0,meals:0,extra:0};
  let personal=0,shared=0;
  function add(day:DayCost,kind:Category,name:string,unit:number,perPerson=false){
    if(!unit)return;
    const total=perPerson?unit*b.people:unit;
    day.lines.push({kind,name,total,perPerson});
    day.total+=total;totals[kind]+=total;
    if(perPerson)personal+=unit;else shared+=unit;
  }
  for(const f of plan.flights){
    add(days.find(d=>d.date===f.date)??unmatched,'flight',f.date.slice(5)+' · '+f.number,cents(f.price),true);
  }
  days.forEach((day,i)=>{
    const stops=stopsForDay(plan.stops,day.id),routes=roads.get(day.id)??[];
    if(stops.length>1&&!routes.length)day.missingRoad=true;
    for(const route of routes){
      if(!route?.complete)day.missingRoad=true;
      for(const s of route?.segments??[]){
        if(s.status!=='ready')continue;
        day.meters+=s.distanceMeters??0;
        if(typeof s.tollYuan==='number'&&Number.isFinite(s.tollYuan)&&s.tollYuan>=0)day.autoToll+=cents(s.tollYuan);
        else day.missingToll=true;
      }
    }
    if(rental){
      if(i>=rental.first&&i<rental.first+rental.count)add(day,'rental','租车',cents(rental.rate));
      if(i===rental.last)add(day,'rental','异地还车费',cents(rental.fee));
    }else if(i<(b.rentalDays??days.length))add(day,'rental','租车',cents(b.rental));
    add(day,'fuel','油费 · '+(day.meters/1000).toFixed(1)+' km',cents(day.meters*b.fuelRate*b.fuelPrice/100000));
    const manual=Object.hasOwn(b.tolls,day.id);
    if(manual)day.missingToll=false;
    add(day,'toll',manual?'过路费 · 手动':'过路费',manual?cents(b.tolls[day.id]):day.autoToll);
    if(hasStays){
      for(const s of stops)if(s.stay)add(day,'room','住宿 · '+(names.get(s.placeId)??'酒店')+' × '+s.stay.rooms+' 间',s.stay.nightCents??cents(s.stay.rate)*s.stay.rooms);
    }else if(i<(b.nights??days.length-1))add(day,'room','住宿',cents(b.room));
    for(const stop of stops)if(stop.role==='visit'&&Object.hasOwn(b.tickets,stop.placeId)){
      add(day,'ticket','门票 · '+(names.get(stop.placeId)??'景点'),cents(b.tickets[stop.placeId]),true);
    }
    add(day,'meals','餐饮',cents(b.meals),true);
    for(const e of b.extras)if(e.dayId===day.id)add(day,'extra',e.name.trim()||'其他费用',cents(e.price),e.perPerson);
  });
  const total=personal*b.people+shared;
  return {days,unmatched,totals,personal,shared,total,average:Math.round(total/b.people),remaining:cents(b.limit)-total,
    meters:days.reduce((n,d)=>n+d.meters,0),missingRoad:days.some(d=>d.missingRoad),missingToll:days.some(d=>d.missingToll)};
}
export type Estimate=ReturnType<typeof estimateBudget>;
