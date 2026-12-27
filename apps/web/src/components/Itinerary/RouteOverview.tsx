import {ChevronRight,LocateFixed,RefreshCw} from 'lucide-react';
import {routeStops} from '../../services/journey';
import {usePlacesStore} from '../../stores/places-store';
import {useRouteStore,routeTotals} from '../../stores/route-store';
import {tripPlaces} from '../../services/trip-catalog';
import {dayColor,dayLabel} from '../../services/trip-days';
import {formatDistance,formatDuration} from './RoutePanel';
export function RouteOverview(){
  const p=usePlacesStore(),r=useRouteStore(),totals=routeTotals(r.dailyRoutes),places=tripPlaces(p),lookup=new Map(places.map(p=>[p.id,p.name]));
  const drivingDays=p.days.filter(d=>routeStops(p,d.id).length>=2).length;
  const uniqueStops=new Set(p.stops.map(s=>s.placeId)).size;
  return <section className="route-overview" aria-label="路线总览统计">
    <div className="overview-actions">
      <h3>{p.days.length} 天 · {p.stops.length} 站{uniqueStops!==p.stops.length&&' · '+uniqueStops+' 个地点'}</h3>
      <button aria-label="查看全部路线" title="查看全部路线" onClick={r.focus}><LocateFixed size={16}/></button>
      {!!drivingDays&&<button aria-label="更新全部道路数据" title="更新路线" disabled={totals.loading} onClick={r.retryAll}><RefreshCw size={15}/></button>}
    </div>
    {!!drivingDays&&<div className="overview-status" data-testid="overview-summary" aria-live="polite" title="驾驶时间不含游览和停留">
      {totals.loading?'正在规划…':!totals.complete?'尚不完整 · ':null}
      {totals.segments?<>{formatDistance(totals.distance)} · {formatDuration(totals.duration)}</>:!totals.loading&&'暂无可用驾车路线'}
      <small>{totals.readyDays} / {drivingDays} 天已规划 · {totals.segments} 个路段</small>
    </div>}
    <div className="overview-days">{p.days.map((day,i)=>{
      const stops=routeStops(p,day.id),route=r.dailyRoutes[day.id];
      const label=dayLabel(i,p.startDate);
      const lodging=stops.filter(s=>s.role==='lodging'&&!('carried' in s)).map(s=>lookup.get(s.placeId));
      return <article key={day.id}>
        <button aria-label={label} onClick={()=>p.selectDay(day.id)}>
          <i style={{background:dayColor(day,i)}}/>{label}<ChevronRight size={16}/>
        </button>
        <p>{stops.map(s=>lookup.get(s.placeId)).join(' → ')||'暂无地点'}</p>
        <small>{route?.status==='ready'&&route.route?
          formatDistance(route.route.totalDistanceMeters)+' · '+formatDuration(route.route.totalDurationSeconds)+(route.route.complete?'':' · 部分不可达')
          :route?.status==='loading'?'正在规划…':route?.error||''}</small>
        {lodging.length>0&&<small>住宿 · {lodging.join('、')}</small>}
      </article>;
    })}</div>
  </section>;
}
