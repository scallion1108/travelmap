import type { PlanStop } from '@travelmap/shared-types';
export const DEFAULT_DAY='day-1';
export const MAX_TRIP_DAYS=30;
export const stopDay=(stop:PlanStop)=>stop.dayId??DEFAULT_DAY;
export const stopsForDay=(stops:PlanStop[],dayId:string)=>stops.filter(s=>stopDay(s)===dayId);
export function validStartDate(value:unknown):value is string {
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||value<'1900-01-01'||value>'9998-12-31')return false;
  const parsed=new Date(`${value}T00:00:00Z`);return Number.isFinite(parsed.getTime())&&parsed.toISOString().slice(0,10)===value;
}
export function dayDate(startDate:string,index:number){
  if(!validStartDate(startDate))return '';
  const date=new Date(`${startDate}T00:00:00Z`);date.setUTCDate(date.getUTCDate()+index);return date.toISOString().slice(0,10);
}
export function dayLabel(index:number,startDate=''){const date=dayDate(startDate,index);return `第 ${index+1} 天${date?` · ${date}`:''}`;}

export const DAY_COLORS=['#2874d6','#d87925','#2b9367','#8758b8','#148fa0','#cf5159','#a58312'];
export const dayColor=(day:{color?:string},index:number)=>day.color??DAY_COLORS[index%DAY_COLORS.length];
