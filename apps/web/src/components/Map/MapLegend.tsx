import {useState} from 'react';
import {Crosshair,ChevronDown,ChevronUp} from 'lucide-react';
import {usePlacesStore} from '../../stores/places-store';
import {useRouteStore} from '../../stores/route-store';
import {dayColor} from '../../services/trip-days';
export function MapLegend(){
  const s=usePlacesStore(),r=useRouteStore(),[routesOpen,setRoutesOpen]=useState(true);
  return <aside className="map-legend" aria-label="地图图例">
    {Object.values(r.dailyRoutes).some(d=>d.route)&&<section className="route-day-legend" aria-label="日期路线图例"><button aria-expanded={routesOpen} onClick={()=>setRoutesOpen(!routesOpen)}>路线日期 {routesOpen?<ChevronUp size={14}/>:<ChevronDown size={14}/>}</button>{routesOpen&&<div><button aria-pressed={s.routeViewMode==='overview'} onClick={s.setOverview}>全部日期</button>{s.days.map((day,i)=><button key={day.id} aria-label={`高亮第 ${i+1} 天路线`} aria-pressed={s.routeViewMode==='day'&&s.activeDayId===day.id} onClick={()=>{s.setTab('plan');s.selectDay(day.id);}}><i style={{background:dayColor(day,i)}}/>第 {i+1} 天{r.dailyRoutes[day.id]?.status==='error'?' · 待重试':''}</button>)}</div>}</section>}
    <button aria-expanded={s.legendOpen} onClick={s.toggleLegend}>地图标识 {s.legendOpen?<ChevronDown size={14}/>:<ChevronUp size={14}/>}</button>{s.legendOpen&&<div>{s.flights.length>0&&<>
      <span><i style={{width:22,borderTop:'3px dashed #7350ba'}}/>航线示意</span>
      <span><i style={{width:22,borderTop:'3px dashed #057c74'}}/>机场接驳</span>
    </>}<span><b className="legend-s">S</b>景点编号</span><span><b className="legend-c">C</b>自定义地点编号</span><span><Crosshair size={19}/>临时选点（未加入行程）</span><span><b className="legend-start">起</b>道路起点</span><span><b className="legend-end">终</b>道路终点</span></div>}
  </aside>;
}
