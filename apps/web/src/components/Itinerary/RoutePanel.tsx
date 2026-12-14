import {routeStops} from '../../services/journey';
import { tripPlaces } from '../../services/trip-catalog';
import { Route,RefreshCw,Maximize2 } from 'lucide-react';
import { useRouteStore } from '../../stores/route-store';
import { usePlacesStore } from '../../stores/places-store';
import { seedPlaces } from '../../services/places';
import { routeStrategies } from '../../../../../packages/geo-utils/src/route-plan';
import type { RouteStrategy } from '@travelmap/shared-types';
export const formatDistance=(meters:number)=>meters<1000?`${Math.round(meters)} 米`:`${(meters/1000).toFixed(1)} 公里`;
export const formatDuration=(seconds:number)=>{const minutes=Math.ceil(seconds/60);return minutes<60?`${minutes} 分钟`:`${Math.floor(minutes/60)} 小时${minutes%60?` ${minutes%60} 分钟`:''}`;};
export function RoutePanel(){
  const s=useRouteStore(),p=usePlacesStore(),route=s.route,stale=s.status!=='ready';
  const today=routeStops(p,p.activeDayId);
  const lookup=new Map(tripPlaces(p).map(p=>[p.id,p.name]));
  return <section className="driving-panel" aria-label="驾车路线"><h3><Route size={16}/>第 {p.days.findIndex(d=>d.id===p.activeDayId)+1} 天驾车路线</h3>
    <label className="route-strategy">路线偏好<select aria-label="驾车路线偏好" disabled={p.readOnly} value={s.strategy} onChange={e=>s.setStrategy(e.target.value as RouteStrategy)}>{Object.entries(routeStrategies).map(([id,item])=><option key={id} value={id}>{item.label}</option>)}</select></label>
    {!!today.length&&<p className="day-route-ends">起点：{lookup.get(today[0].placeId)}<br/>终点：{lookup.get(today.at(-1)!.placeId)}<br/>{today.filter(stop=>stop.role==='lodging'&&!('carried' in stop)).map(stop=>`住宿：${lookup.get(stop.placeId)}`).join(' · ')||'未设置住宿地点'}</p>}
    {route&&Date.now()-Date.parse(route.updatedAt)>86400000&&<p className="route-warning">道路缓存已超过 24 小时，可重新规划获取最新结果。</p>}
    {s.status==='idle'?<p>至少加入两个地点，将按行程顺序规划路线。</p>:<>
      {s.status==='loading'&&<p className="route-progress" aria-live="polite">正在更新驾车路线…</p>}
      {s.error&&<p className="route-error" role="alert">{s.error}</p>}
      {route&&<>
        {stale&&<p className="route-stale">下方及地图显示上次结果，已过期，不代表当前行程。</p>}
        {route.segments.some(segment=>segment.status==='ready')?<div className={`route-summary ${stale?'is-stale':''}`} data-testid="route-summary"><small>{stale?'上次结果':route.complete?'全程合计':'仅已规划路段合计（路线不完整）'}</small><strong>{formatDistance(route.totalDistanceMeters)}</strong><span>预计驾驶 {formatDuration(route.totalDurationSeconds)}</span></div>:<p className="route-error">暂无可用驾车路段，不显示全程距离和时间。</p>}
        <ol className="route-segments">{route.segments.map((segment,i)=><li key={segment.id} data-route-segment={segment.id}><strong>{i+1}. {lookup.get(segment.originId)||segment.originName} → {lookup.get(segment.destinationId)||segment.destinationName}</strong>{segment.status==='ready'?<span>{formatDistance(segment.distanceMeters!)} · {formatDuration(segment.durationSeconds!)}</span>:<p className="route-error">{segment.error||'此段暂无可行驾车路线'}</p>}{segment.warnings.map((message,index)=><p className="route-warning" key={index}>{message}</p>)}</li>)}</ol>
        <p className="route-credit">道路路线 © 高德地图 · {routeStrategies[route.strategy].label}<br/>更新于 {new Date(route.updatedAt).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false})} · 驾驶时间不含游览和停留</p>
      </>}
      <div className="route-actions"><button onClick={s.retry} disabled={s.status==='loading'}><RefreshCw size={13}/>重新规划</button>{route?.segments.some(segment=>segment.geometry.length>1)&&<button onClick={s.focus}><Maximize2 size={13}/>查看{stale?'上次':'整条'}路线</button>}</div>
    </>}
    <p className="route-footnote">按选点附近道路规划；山峰、湖心等代表点未核验驾车入口，建议改选景区入口或停车场。</p>
  </section>;
}
