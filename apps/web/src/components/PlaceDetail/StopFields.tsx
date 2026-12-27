import type {DestinationRole,PlanStop} from '@travelmap/shared-types';
import {usePlacesStore} from '../../stores/places-store';
import {stopDay,stopsForDay} from '../../services/trip-days';
import {visitTime} from '../../services/journey';

export function StopFields({stop}:{stop:PlanStop}){
  const s=usePlacesStore(),day=s.days.find(d=>d.id===s.activeDayId)!;
  if(stop.stay)return <p className="trip-detail-day">已安排住宿 · 在「住宿」中调整日期与房费</p>;
  const occupied=s.stops.some(t=>stopDay(t)===day.id&&t.role==='lodging'&&t.placeId!==stop.placeId);
  const defaultMinutes=visitTime({...stop,visitMinutes:undefined},day);
  const options=[...new Set([0,15,30,45,60,90,120,150,180,240,300,360,480,600,720,visitTime(stop,day)])]
    .sort((a,b)=>a-b);
  return <div className="stop-fields" role="group" aria-label="调整地点安排">
    <select aria-label="地点所属日期" title="移动到其他日期" value={day.id}
      onChange={e=>s.moveStopToDay(stop.placeId,e.target.value,true)}>
      {s.days.map((d,i)=>{
        const target=stopsForDay(s.stops,d.id);
        const reason=d===day?'':target.some(t=>t.placeId===stop.placeId)?'已有此站':
          stop.role==='lodging'&&target.some(t=>t.role==='lodging')?'已有住宿':'';
        return <option key={d.id} value={d.id} disabled={!!reason}>第 {i+1} 天{reason&&' · '+reason}</option>;
      })}
    </select>
    <select aria-label="地点类型" title="调整地点类型" value={stop.role}
      onChange={e=>s.setStopRole(stop.placeId,e.target.value as DestinationRole)}>
      <option value="visit">目的地</option>
      <option value="waypoint">途经点</option>
      <option value="lodging" disabled={occupied}>住宿{occupied&&' · 当天已有住宿'}</option>
    </select>
    {stop.role!=='lodging'&&<select aria-label="停留时间" title="停留时间" value={stop.visitMinutes??defaultMinutes}
      onChange={e=>s.setVisitMinutes(day.id,stop.placeId,e.target.value===''?undefined:Number(e.target.value))}>
      {stop.visitMinutes!=null&&<option value="">跟随默认 · {defaultMinutes} 分钟</option>}
      {options.map(n=><option key={n} value={n}>{n} 分钟</option>)}
    </select>}
  </div>;
}
