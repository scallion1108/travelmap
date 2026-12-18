import {routeStops} from '../../services/journey';
import {usePlacesStore} from '../../stores/places-store';
import {useRouteStore,routeTotals} from '../../stores/route-store';
import {tripPlaces} from '../../services/trip-catalog';
import {stopsForDay,dayColor,dayLabel} from '../../services/trip-days';
import {formatDistance,formatDuration} from './RoutePanel';
export function RouteOverview(){
  const p=usePlacesStore(),r=useRouteStore(),totals=routeTotals(r.dailyRoutes),places=tripPlaces(p),lookup=new Map(places.map(p=>[p.id,p.name]));
  const uniqueStops=new Set(p.stops.map(s=>s.placeId)).size;
  const drivingDays=p.days.filter(d=>routeStops(p,d.id).length>=2).length;
  return <section className="route-overview" aria-label="路线总览统计">
    <h3>{p.days.length} 天 · {p.stops.length} 站{uniqueStops!==p.stops.length&&' · '+uniqueStops+' 个地点'}</h3>
    {!!drivingDays&&<>
      <div className="route-summary" data-testid="overview-summary">
        {!totals.complete&&<small>仅统计已规划路段（尚不完整）</small>}
        {totals.segments?<><strong>{formatDistance(totals.distance)}</strong><span>预计驾驶 {formatDuration(totals.duration)}</span></>:!totals.loading&&<span>暂无可用驾车路线</span>}
        <small aria-live="polite">{totals.loading?'规划中 · ':''}{totals.readyDays} / {drivingDays} 天已规划 · {totals.segments} 个路段</small>
      </div>
      <p className="route-footnote">驾驶时间不含游览和停留。</p>
    </>}
    <div className="overview-actions">
      <button onClick={r.focus}>查看全部路线</button>
      {!!drivingDays&&<button aria-label="更新全部道路数据" disabled={totals.loading} onClick={r.retryAll}>更新路线</button>}
    </div>
    <div className="overview-days">{p.days.map((day,i)=>{const stops=routeStops(p,day.id),route=r.dailyRoutes[day.id];return <article key={day.id}><button onClick={()=>p.selectDay(day.id)}><i style={{background:dayColor(day,i)}}/>{dayLabel(i,p.startDate)}<span aria-hidden="true">→</span></button><p>{stops.map(s=>lookup.get(s.placeId)).join(' → ')||'暂无地点'}</p><small>{route?.status==='ready'&&route.route?`${formatDistance(route.route.totalDistanceMeters)} · ${formatDuration(route.route.totalDurationSeconds)}${route.route.complete?'':' · 部分不可达'}`:route?.status==='loading'?'正在规划…':route?.error||''}</small><small>{stops.filter(s=>s.role==='lodging'&&!('carried' in s)).map(s=>`住宿 · ${lookup.get(s.placeId)}`).join(' · ')}</small></article>;})}</div>
  </section>;
}
