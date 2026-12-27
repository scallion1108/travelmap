import {DateField} from '../DateField';
import { useState } from 'react';
import { Plus, Trash2, Route } from 'lucide-react';
import { usePlacesStore } from '../../stores/places-store';
import { dayLabel,MAX_TRIP_DAYS,stopsForDay } from '../../services/trip-days';
export function TripDays(){
  const s=usePlacesStore(),[deleting,setDeleting]=useState<string|null>(null);
  const currentIndex=s.days.findIndex(d=>d.id===s.activeDayId);
  const count=stopsForDay(s.stops,s.activeDayId).length;
  return <section className="trip-days" aria-label="旅行日管理"><button className="overview-switch" aria-label={s.routeViewMode==='day'?'返回路线总览':'路线总览'} aria-pressed={s.routeViewMode==='overview'} onClick={s.setOverview}><Route size={16}/>路线总览</button>
    {(!s.readOnly||s.startDate)&&<DateField label="出发日期" placeholder="出发日期" disabled={s.readOnly} value={s.startDate} min="1900-01-01" max="9998-12-31" onChange={s.setStartDate}/> }
    <div className="trip-day-controls"><label><select aria-label="当前旅行日" value={s.routeViewMode==='overview'?'overview':s.activeDayId} onChange={e=>{setDeleting(null);if(e.target.value==='overview')s.setOverview();else s.selectDay(e.target.value);}}><option value="overview">{s.routeViewMode==='overview'?'选择旅行日':'路线总览'}</option>{s.days.map((day,i)=><option key={day.id} value={day.id}>{dayLabel(i,s.startDate)} · {stopsForDay(s.stops,day.id).length} 个地点</option>)}</select></label>
    <button aria-label="新增旅行日" title="新增旅行日" disabled={s.readOnly||s.days.length>=MAX_TRIP_DAYS} onClick={()=>{setDeleting(null);s.addDay();}}><Plus size={16}/></button>
    <button aria-label="删除当前旅行日" title="删除当前旅行日" disabled={s.readOnly||s.days.length===1||s.routeViewMode==='overview'} onClick={()=>setDeleting(s.activeDayId)}><Trash2 size={15}/></button></div>
    {deleting===s.activeDayId&&<div className="trip-day-confirm" role="group" aria-label="删除旅行日确认"><p>删除第 {currentIndex+1} 天及当天 {count} 个地点安排？{s.days.some(d=>d.rental&&(d.id===deleting||d.rental.endDayId===deleting))&&'关联的租车安排也会移除。'}{s.budget&&'当天的手填过路费和其他费用也会删除。'}地点资料和收藏会保留，后续日期将向前顺延。</p><button onClick={()=>{s.deleteDay(deleting);setDeleting(null);}}>确认删除这一天</button><button onClick={()=>setDeleting(null)}>取消删除旅行日</button></div>}
  </section>;
}
