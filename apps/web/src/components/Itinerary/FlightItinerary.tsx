import {Plane,X,MapPinned,AlertTriangle,Clock3} from 'lucide-react';
import {useWorkspaceMap} from '../../services/workspace-map';
import {usePlacesStore} from '../../stores/places-store';
import {useRouteStore} from '../../stores/route-store';
import {useFlightPlan,useFlightRoutes} from '../../stores/flight-routes';
import {airport,airportGroups,clock,minutes,defaultTiming,driveMinutes,estimateDay,
  type Connection,type Position,type Timing} from '../../services/flight-plan';
import {cities,quoteId} from '../../services/flights';
import {routeStops,visitTime,rentalPlan} from '../../services/journey';
import {routeInputKey} from '../../../../../packages/geo-utils/src/route-plan';
import {formatDistance,formatDuration} from './RoutePanel';

function viewBounds(points:Position[]):[Position,Position]{
  const min:Position=[Infinity,Infinity],max:Position=[-Infinity,-Infinity];
  for(const [x,y] of points){
    min[0]=Math.min(x,min[0]);min[1]=Math.min(y,min[1]);
    max[0]=Math.max(x,max[0]);max[1]=Math.max(y,max[1]);
  }
  return [min,max];
}

function AirportTiming({dayId,links}:{dayId:string;links:Connection[]}){
  const p=usePlacesStore(),routing=useRouteStore(),transfer=useFlightRoutes();
  const workspace=useWorkspaceMap();
  const day=p.days.find(d=>d.id===dayId)!;
  const timing=day.flightTiming??defaultTiming;
  const stops=routeStops(p,dayId),rental=rentalPlan(p.days),index=p.days.indexOf(day);
  const pickupTime=rental?.first===index?rental.pickup:undefined;
  const road=routing.dailyRoutes[dayId];
  const start=links.filter(l=>l.kind==='pickup'),finish=links.filter(l=>l.kind==='dropoff');
  function route(link:Connection){
    const d=transfer.dailyRoutes[link.dayId];
    return d?.status==='ready'&&d.inputKey===routeInputKey(link.points,routing.strategy)?d.route:null;
  }
  const timingLink=(l:Connection)=>l?{time:l.time,drive:driveMinutes(route(l))}:undefined;
  const adjusted={...timing,start:pickupTime??timing.start,stay:stops.reduce((n,s)=>n+visitTime(s,day),0),
    pickup:pickupTime&&start.length?minutes(pickupTime)-start[0].time:timing.pickup};
  const duration=road?.route?.complete?road.route.segments.reduce((sum,s)=>sum+Math.ceil((s.durationSeconds??0)/60),0):null;
  const result=estimateDay(adjusted,1,
    stops.length<2?0:road?.status==='ready'?duration:null,timingLink(start[0]),timingLink(finish[0]));
  if(rental?.last===index&&result.latest!==null&&finish.length){
    result.latest=Math.min(result.latest,minutes(rental.dropoff)-(driveMinutes(route(finish[0]))??0));
    result.slack=result.end===null?null:result.latest-result.end;
  }
  const adjust=(patch:Partial<Timing>)=>p.setFlightTiming(dayId,{...timing,...patch});
  const ambiguous=start.length>1||finish.length>1;
  return <section className="airport-timing" aria-label="机场接驳">
    <h4><Clock3 size={14}/>第 {p.days.indexOf(day)+1} 天 · 机场接驳</h4>
    {links.map(link=>{
      const r=route(link),pickup=link.kind==='pickup',state=transfer.dailyRoutes[link.dayId];
      const error=state?.status==='error'||r&&!r.complete;
      return <div className="airport-road" key={link.dayId}>
        <span>{pickup?link.airport.code.toUpperCase():link.points[0].name} → {pickup?link.points[1].name:link.airport.code.toUpperCase()}</span>
        {r?.complete?<button title="在地图上查看接驳道路" onClick={()=>workspace.provider.fitBounds(viewBounds(r.segments.flatMap(s=>s.geometry)))}>
          {formatDistance(r.totalDistanceMeters)} · {formatDuration(r.totalDurationSeconds)} ↗</button>:
          error?<button title={state?.error||r?.segments[0]?.error} onClick={transfer.retryAll}>接驳不可用 · 重试</button>:<small>正在规划…</small>}
      </div>;
    })}
    {ambiguous?<p className="flight-conflict">当天有多条到达或出发航班，请核对后再估算时间。</p>:<>
      {start.length>0&&adjusted.pickup<timing.pickup&&<p className="flight-conflict">请检查落地与取车时间</p>}
      {start.length>0&&<p>计划 {clock(start[0].time+adjusted.pickup)} 出发{result.start!==null?'，约 '+clock(result.start)+' 到首站':'，到达时间待定'}</p>}
      {result.end!==null&&<p>预计 {clock(result.end)} 结束当天行程</p>}
      {result.latest!==null&&<p>最晚 {clock(result.latest)} 离开末站前往机场</p>}
      {result.slack!==null&&<strong className={result.slack<0?'flight-conflict':'flight-margin'}>
        {result.slack<0&&<AlertTriangle size={14}/>}{result.slack<0?'时间冲突，需提前 ':'预计余量 '}{Math.abs(result.slack)} 分钟
      </strong>}
      {result.end===null&&<p>驾车数据不全，暂无法估算全天时间。</p>}
      <details>
        <summary>调整时间预留</summary>
        {!start.length&&!pickupTime&&<label>首站开始<input type="time" disabled={p.readOnly} value={timing.start} onChange={e=>adjust({start:e.target.value})}/></label>}
        {(['pickup','stay','lead'] as const).map(k=>{
          if((k==='pickup'&&(!start.length||pickupTime))||(k==='lead'&&!finish.length))return null;
          const label={pickup:'落地至取车',stay:'每个游览点',lead:'提前到机场（含还车）'}[k];
          return <label key={k}>{label} · 分钟<input key={timing[k]} type="number" min={0} max={720} defaultValue={timing[k]} disabled={p.readOnly}
            onBlur={e=>{const el=e.currentTarget;if(el.value!==''&&el.checkValidity())adjust({[k]:el.valueAsNumber});else el.value=String(timing[k]);}}
            onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}}/></label>;
        })}
        <small>未匹配航站楼时按机场参考点估算。接驳里程单列，途经点和住宿不计游览时间。</small>
      </details>
    </>}
  </section>;
}

export function FlightItinerary(){
  const p=usePlacesStore(),{legs,links}=useFlightPlan(),workspace=useWorkspaceMap();
  const overview=p.routeViewMode==='overview';
  return <>
    {legs.map(leg=>{
      const {row}=leg;
      const arrivalOnly=!!leg.arrivalDay&&(overview?!leg.departureDay:
        leg.arrivalDay===p.activeDayId&&leg.departureDay!==p.activeDayId);
      if(!overview&&!arrivalOnly&&(leg.departureDay||leg.arrivalDay)&&leg.departureDay!==p.activeDayId)return null;
      const index=p.days.findIndex(d=>d.id===(arrivalOnly?leg.arrivalDay:leg.departureDay));
      const overlap=legs.some(other=>other!==leg&&
        other.row.date+'T'+other.row.depart<leg.arrivalDate+'T'+row.arrive&&
        row.date+'T'+row.depart<other.arrivalDate+'T'+other.row.arrive);
      return <article className="trip-flight" key={quoteId(row)}>
        <div><Plane size={14}/>{arrivalOnly?leg.arrivalDate:row.date} · {index>=0?'第 '+(index+1)+' 天':p.startDate?'行程日期外':'待设置行程日期'} · {row.number}
          {!p.readOnly&&<button aria-label={'移除航班 '+row.number} title="从行程移除" onClick={()=>p.removeFlight(leg.id)}><X size={15}/></button>}
        </div>
        <strong>{cities[row.origin]} {row.depart}{arrivalOnly?' 前日':''} → {cities[row.destination]} {row.arrive}{row.overnight&&!arrivalOnly?' +1':''}</strong>
        <small>{[row.from,row.to,'¥'+row.price].filter(Boolean).join(' · ')}</small>
        {overlap&&<p className="flight-conflict">与行程中的其他航班时间重叠</p>}
        {(['from','to'] as const).map(side=>{
          if(leg[side])return null;
          const code=side==='from'?row.origin:row.destination;
          return <select key={side} aria-label={side==='from'?'确认起飞机场':'确认到达机场'} value="" disabled={p.readOnly}
            onChange={e=>p.setAirport(leg.id,side,e.target.value)}>
            <option value="" disabled>{side==='from'?'请选择起飞机场':'请选择到达机场'}</option>
            {airportGroups[code]?.map(v=><option key={v}>{airport(v)?.name}</option>)}
          </select>;
        })}
        {leg.geometry.length>0&&<button className="view-flight" onClick={()=>workspace.provider.fitBounds(viewBounds(leg.geometry))}><MapPinned size={13}/>查看航线</button>}
      </article>;
    })}
    {p.days.map(d=>{
      if(!overview&&p.activeDayId!==d.id)return null;
      const matches=links.filter(l=>l.dateId===d.id);
      return matches.length?<AirportTiming key={d.id} dayId={d.id} links={matches}/>:null;
    })}
  </>;
}
