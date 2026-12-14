import {routeStops} from '../../services/journey';
import {usePlacesStore} from '../../stores/places-store';
import {useRouteStore,routeTotals} from '../../stores/route-store';
import {tripPlaces} from '../../services/trip-catalog';
import {stopsForDay,dayColor,dayLabel} from '../../services/trip-days';
import {formatDistance,formatDuration} from './RoutePanel';
export function RouteOverview(){
  const p=usePlacesStore(),r=useRouteStore(),totals=routeTotals(r.dailyRoutes),places=tripPlaces(p),lookup=new Map(places.map(p=>[p.id,p.name]));
  return <section className="route-overview" aria-label="路线总览统计">
    <h3>整趟旅行 · {p.days.length} 天</h3><p>{p.stops.length} 次目的地安排 · {new Set(p.stops.map(s=>s.placeId)).size} 个不同地点</p>
    <div className="route-summary" data-testid="overview-summary"><small>{totals.complete?'全部有效路线合计':'已完成路段合计（尚不完整）'}</small>{totals.segments?<><strong>{formatDistance(totals.distance)}</strong><span>预计驾驶 {formatDuration(totals.duration)}</span></>:<span>暂无可汇总的驾车路线</span>}<small>{totals.readyDays} / {p.days.filter(d=>routeStops(p,d.id).length>=2).length} 天已计算 · {totals.segments} 条有效路段</small></div>
    {totals.loading&&<p aria-live="polite">正在分批规划各天道路…</p>}
    <div className="overview-actions"><button onClick={r.focus}>查看全部路线</button><button disabled={totals.loading} onClick={r.retryAll}>更新全部道路数据</button></div>
    <p className="route-footnote">仅累计真实道路结果，驾驶时间不含游览和停留。缺失、失败或已过期路段不计入当前合计。</p>
    <div className="overview-days">{p.days.map((day,i)=>{const stops=routeStops(p,day.id),route=r.dailyRoutes[day.id];return <article key={day.id}><button onClick={()=>p.selectDay(day.id)}><i style={{background:dayColor(day,i)}}/>{dayLabel(i,p.startDate)}<span>查看当天 →</span></button><p>{stops.map(s=>lookup.get(s.placeId)).join(' → ')||'尚未添加地点'}</p><small>{route?.status==='ready'&&route.route?`${formatDistance(route.route.totalDistanceMeters)} · ${formatDuration(route.route.totalDurationSeconds)}${route.route.complete?'':' · 部分不可达'}`:route?.status==='loading'?'正在规划…':route?.error||'至少两个地点才规划道路'}</small><small>{stops.filter(s=>s.role==='lodging'&&!('carried' in s)).map(s=>`住宿：${lookup.get(s.placeId)}`).join(' · ')}</small></article>;})}</div>
  </section>;
}
