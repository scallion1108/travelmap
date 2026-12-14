import {useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {BedDouble,CarFront,Clock3,X,MapPin,ArrowRight} from 'lucide-react';
import type {Place,Rental} from '@travelmap/shared-types';
import {usePlacesStore} from '../../stores/places-store';
import {useRouteStore} from '../../stores/route-store';
import {useFlightPlan,useFlightRoutes} from '../../stores/flight-routes';
import {tripPlaces} from '../../services/trip-catalog';
import {dayLabel,stopsForDay} from '../../services/trip-days';
import {onlinePlaces} from '../../services/online-places';
import {clock,minutes,defaultTiming,driveMinutes} from '../../services/flight-plan';
import {rentalPlan,rentalWarnings,timeline,visitTime} from '../../services/journey';
import {routeDistance,routeInputKey} from '../../../../../packages/geo-utils/src/route-plan';
import {money} from '../../services/budget';
import './journey.css';

const tabs=[['住宿',BedDouble],['租车',CarFront],['时间轴',Clock3]] as const;
export function JourneyTools(){
  const [tab,setTab]=useState<number|null>(null);
  const p=usePlacesStore();
  const [index,setIndex]=useState(0);
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{if(tab!==null&&!ref.current?.open)ref.current?.showModal();},[tab]);
  const close=()=>setTab(null);
  const day=p.days[index];
  return <>
    <div className="journey-tools">{tabs.map(([title,Icon],i)=>
      <button key={title} onClick={()=>{setIndex(p.routeViewMode==='overview'?0:p.days.findIndex(d=>d.id===p.activeDayId));setTab(i);}}>
        <Icon size={16}/>{title}</button>)}</div>
    {tab!==null&&day&&createPortal(<dialog className="journey-dialog" aria-label={tabs[tab][0]+'安排'} ref={ref} onCancel={close}>
      <header><h2>{['住宿安排','租车安排','每日时间轴'][tab]}</h2>
        {p.readOnly&&<small>只读</small>}
        <button aria-label="关闭安排" onClick={close}><X size={20}/></button>
      </header>
      {tab!==1&&<DaySelect label={tab===0?'查看旅行日':'时间轴日期'} value={index} change={setIndex}/>}
      {tab===0?<HotelForm key={day.id} index={index} close={close}/>:tab===1?<CarForm close={close}/>:<Schedule key={day.id} index={index} changeDay={setIndex}/>}
    </dialog>,document.getElementById('root')!)}
  </>;
}

function DaySelect({value,label,change,min=0,checkout=false}:{value:number;label:string;change:(i:number)=>void;min?:number;checkout?:boolean}){
  const p=usePlacesStore();
  return <label>{label}<select aria-label={label} value={value} onChange={e=>change(Number(e.target.value))}>
    {Array.from({length:p.days.length+Number(checkout)},(_,i)=>i>=min&&<option key={i} value={i}>{dayLabel(i,p.startDate)}{i===p.days.length?'（行程后）':''}</option>)}
  </select></label>;
}

function HotelForm({index,close}:{index:number;close:()=>void}){
  const p=usePlacesStore(),places=tripPlaces(p),today=stopsForDay(p.stops,p.days[index].id);
  const selected=today.find(s=>s.stay)??today.filter(s=>s.role==='lodging').at(-1);
  const stay=selected?.stay;
  const booked=stay?p.days.map((d,i)=>stopsForDay(p.stops,d.id).some(s=>s.stay?.bookingId===stay.bookingId)?i:-1).filter(i=>i>=0):[];
  const [first,setFirst]=useState(booked[0]??index),[until,setUntil]=useState((booked.at(-1)??index)+1);
  const [rooms,setRooms]=useState(stay?.rooms??1),[price,setPrice]=useState(stay?.rate??p.budget?.room??0);
  const [hotel,setHotel]=useState(places.find(v=>v.id===selected?.placeId));
  const [results,setResults]=useState<Place[]>([]),[query,setQuery]=useState(''),[message,setMessage]=useState('');
  const controller=useRef<AbortController|null>(null);
  useEffect(()=>()=>controller.current?.abort(),[]);
  const end=stopsForDay(p.stops,p.days[first].id).filter(s=>s.role!=='lodging').at(-1);
  const anchor=places.find(v=>v.id===end?.placeId);
  const candidates=places.filter(v=>v.source==='user'||v.category==='hotel'||p.stops.some(s=>s.placeId===v.id&&s.role==='lodging'));
  const distance=(v:Place)=>anchor?routeDistance(v.coordinate,anchor.coordinate):0;
  async function search(nearby:boolean){
    controller.current?.abort();
    const current=new AbortController();controller.current=current;
    setMessage('正在查询…');setResults([]);
    try{
      const items=nearby&&anchor?await onlinePlaces.hotels(anchor.coordinate,current.signal):await onlinePlaces.searchPlaces(query.trim(),current.signal);
      if(current.signal.aborted)return;
      const matches=items.filter(v=>v.category==='hotel').sort((a,b)=>distance(a)-distance(b));
      setResults(matches);setMessage(matches.length?'':'未找到住宿，请换个关键词或选择地图自定义地点。');
    }catch(e){if(!current.signal.aborted)setMessage(e instanceof Error?e.message:'查询失败');}
  }
  const affected=p.days.slice(first,until).flatMap(d=>stopsForDay(p.stops,d.id));
  const conflicts=affected.filter(s=>s.role==='lodging'&&(s.stay?s.stay.bookingId!==stay?.bookingId:s.placeId!==hotel?.id));
  const occupied=affected.some(s=>s.placeId===hotel?.id&&s.role!=='lodging');
  return <form onSubmit={e=>{
    e.preventDefault();if(!hotel||p.readOnly||occupied)return;
    if(conflicts.length&&!window.confirm('将替换所选日期的已有住宿，确认继续？'))return;
    p.bookHotel(hotel,first,until,{bookingId:stay?.bookingId??crypto.randomUUID(),rooms,rate:price});close();
  }}>
    <fieldset disabled={p.readOnly}>
      <div className="journey-pair">
        <DaySelect label="入住" value={first} change={i=>{setFirst(i);setUntil(Math.max(i+1,until));controller.current?.abort();setResults([]);setMessage('');}}/>
        <DaySelect label="退房" min={first+1} checkout value={until} change={setUntil}/>
      </div>
      {!p.readOnly&&<>
        {anchor&&<button type="button" className="journey-near" onClick={()=>search(true)}><MapPin size={16}/>查找「{anchor.name}」附近住宿</button>}
        <div className="hotel-search"><input aria-label="酒店名称" placeholder="城市或酒店名称" value={query} maxLength={80} onChange={e=>setQuery(e.target.value)}
          onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();if(query.trim().length>=2)void search(false);}}}/>
          <button type="button" disabled={query.trim().length<2} onClick={()=>search(false)}>搜索</button></div>
        {message&&<small role="status">{message}</small>}
        {!!results.length&&<div className="hotel-results">{results.map(v=><button type="button" key={v.id} aria-pressed={hotel?.id===v.id} onClick={()=>setHotel(v)}>
          <b>{v.name}</b><small>{anchor?'直线 '+(distance(v)/1000).toFixed(1)+' km · ':''}{v.address}</small>
        </button>)}</div>}
        {!!candidates.length&&<label>已有住宿或自定义地点<select aria-label="选择已有地点" value={candidates.some(v=>v.id===hotel?.id)?hotel?.id:''} onChange={e=>setHotel(candidates.find(v=>v.id===e.target.value))}>
          <option value="">选择地点</option>{candidates.map(v=><option key={v.id} value={v.id}>{v.name}</option>)}
        </select></label>}
      </>}
      <div className="journey-summary">{hotel?.name??'尚未选择住宿'}</div>
      <div className="journey-pair">
        <label>房间数<input type="number" min="1" max="99" required defaultValue={rooms} onChange={e=>setRooms(Number(e.target.value))}/></label>
        <label>每间每晚（元）<input type="number" min="0" max="999999" step=".01" placeholder="待填" defaultValue={price||''} onChange={e=>setPrice(Number(e.target.value))}/></label>
      </div>
    </fieldset>
    <p>{until-first} 晚 · {rooms} 间 · {price?money(Math.round(price*100)*rooms*(until-first)):'暂未计房费'}。设置住宿后按已安排的房晚计算。</p>
    {occupied&&<p role="alert">该地点已安排为当天游览点或途经点，请先调整地点。</p>}
    {!!conflicts.length&&<p role="alert">保存将替换所选日期的已有住宿。</p>}
    {!p.readOnly&&<footer>{stay&&<button type="button" onClick={()=>{p.cancelHotel(stay.bookingId);close();}}>移除此段住宿</button>}
      <button disabled={!hotel||occupied} className="journey-save">保存住宿</button></footer>}
  </form>;
}

function CarForm({close}:{close:()=>void}){
  const p=usePlacesStore(),{legs,links}=useFlightPlan(),old=rentalPlan(p.days);
  const inbound=links.find(l=>l.kind==='pickup')?.leg??legs.find(l=>l.arrivalDay&&!links.some(x=>x.leg===l&&x.kind==='dropoff'));
  const outbound=links.filter(l=>l.kind==='dropoff').at(-1)?.leg??legs.filter(l=>l.departureDay&&l!==inbound).at(-1);
  const suggested=(arrive:boolean)=>{
    const leg=arrive?inbound:outbound;
    if(!leg)return;
    const i=p.days.findIndex(d=>d.id===(arrive?leg.arrivalDay:leg.departureDay));
    const timing=p.days[i].flightTiming??defaultTiming;
    const t=arrive?minutes(leg.row.arrive)+timing.pickup:minutes(leg.row.depart)-timing.lead;
    const day=i+Math.floor(t/1440);
    if(!p.days[day])return;
    return {day,time:clock((t+1440)%1440),location:(arrive?leg.to?.name||leg.row.to:leg.from?.name||leg.row.from)??'',flight:leg.row.number};
  };
  const a=suggested(true),z=suggested(false);
  const [first,setFirst]=useState(old?.first??a?.day??0);
  const [r,set]=useState<Rental>(old??{endDayId:p.days[z?.day??p.days.length-1].id,pickup:a?.time??'09:00',dropoff:z?.time??'18:00',
    from:a?.location??'',to:z?.location??a?.location??'',rate:p.budget?.rental??0,fee:0});
  const patch=(v:Partial<Rental>)=>set(prev=>({...prev,...v}));
  const days=p.days.map((d,i)=>({...d,rental:first===i?r:undefined})),plan=rentalPlan(days);
  const end=days.findIndex(d=>d.id===r.endDayId),invalid=end<first||first===end&&r.dropoff<=r.pickup;
  if(p.readOnly&&!old)return <p>未安排租车</p>;
  return <form onSubmit={e=>{e.preventDefault();if(plan&&!p.readOnly){p.setRental(first,r);close();}}}>
    <fieldset disabled={p.readOnly}>
      {[true,false].map(pick=>{
        const label=pick?'取车':'还车',flight=pick?a:z;
        return <section key={label}>
          <div className="journey-pair">
            <DaySelect label={label+'日期'} value={pick?first:end} change={i=>pick?setFirst(i):patch({endDayId:days[i].id})}/>
            <label>{label}时间<input type="time" required value={pick?r.pickup:r.dropoff} onChange={e=>patch(pick?{pickup:e.target.value}:{dropoff:e.target.value})}/></label>
          </div>
          <label>{label}地点<input required maxLength={100} placeholder="机场或门店" value={pick?r.from:r.to} onChange={e=>patch(pick?{from:e.target.value}:{to:e.target.value})}/></label>
          {flight&&!p.readOnly&&<button type="button" className="journey-near" onClick={()=>{
            if(pick){setFirst(flight.day);patch({pickup:flight.time,from:flight.location});}
            else patch({dropoff:flight.time,endDayId:days[flight.day].id,to:flight.location});
          }}>按 {flight.flight} 安排{label} · {flight.time}</button>}
        </section>;
      })}
      <div className="journey-pair">
        <label>日租金（元）<input type="number" min="0" max="999999" step=".01" defaultValue={r.rate||''} placeholder="0" onChange={e=>patch({rate:Number(e.target.value)})}/></label>
        <label>异地还车费（元）<input type="number" min="0" max="999999" step=".01" defaultValue={r.fee||''} placeholder="0" onChange={e=>patch({fee:Number(e.target.value)})}/></label>
      </div>
    </fieldset>
    {invalid&&<p role="alert">还车时间应晚于取车时间。</p>}
    {plan&&<div className="journey-summary">计租 {plan.count} 天 · {money(Math.round(r.rate*100)*plan.count+Math.round(r.fee*100))}</div>}
    {rentalWarnings(days,legs).map((t,i)=><p key={i} role="alert">{t}</p>)}
    <p>每满 24 小时计一天，不足一天按一天估算。门店地址用于时间轴，油费按地图路线估算。</p>
    {!p.readOnly&&<footer>{old&&<button type="button" onClick={()=>{p.setRental(0);close();}}>移除租车</button>}
      <button disabled={!plan} className="journey-save">保存租车</button></footer>}
  </form>;
}

function Schedule({index,changeDay}:{index:number;changeDay:(i:number)=>void}){
  const p=usePlacesStore(),routes=useRouteStore(),airport=useFlightRoutes(),{legs,links}=useFlightPlan();
  const day=p.days[index],timing=day.flightTiming??defaultTiming,rental=rentalPlan(p.days);
  const names=new Map(tripPlaces(p).map(v=>[v.id,v.name]));
  const road=routes.dailyRoutes[day.id];
  function transfer(kind:'pickup'|'dropoff'){
    const matches=links.filter(l=>l.dateId===day.id&&l.kind===kind);
    if(matches.length!==1)return;
    const l=matches[0],d=airport.dailyRoutes[l.dayId];
    return {time:l.time,drive:d?.status==='ready'&&d.inputKey===routeInputKey(l.points,routes.strategy)?driveMinutes(d.route):null};
  }
  const ambiguous=['pickup','dropoff'].some(kind=>links.filter(l=>l.dateId===day.id&&l.kind===kind).length>1);
  const pick=transfer('pickup'),back=transfer('dropoff');
  const events=timeline(p,day,names,road?.status==='ready'?road.route:null,legs,pick,back,ambiguous);
  const visits=stopsForDay(p.stops,day.id).filter(s=>s.role==='visit');
  return <>
    <details><summary>调整出发与停留时间</summary>
      <fieldset disabled={p.readOnly}>
        {!pick&&rental?.first!==index&&<label>当天出发<input type="time" defaultValue={timing.start} onChange={e=>p.setFlightTiming(day.id,{...timing,start:e.target.value})}/></label>}
        {visits.map(s=><label className="duration" key={s.placeId}>{names.get(s.placeId)} · 分钟
          <input type="number" min="0" max="720" defaultValue={s.visitMinutes} placeholder={String(visitTime(s,day))}
            onChange={e=>p.setVisitMinutes(day.id,s.placeId,e.target.value===''?undefined:e.target.valueAsNumber)}
            onBlur={e=>{if(!e.target.checkValidity())e.target.value=String(visitTime(s,day));}}/></label>)}
      </fieldset>
    </details>
    {rentalWarnings(p.days,legs).map((t,i)=><p role="alert" key={i}>{t}</p>)}
    {events.some(e=>e.warning)&&<p role="alert">行程可能赶不上还车或值机，请提前出发或缩短停留。</p>}
    {ambiguous?<p role="alert">当天有多条机场接驳，暂不推算行程时间。</p>:events.some(e=>e.time===null)&&<p>部分路段缺少车程，后续时间待定。</p>}
    {!events.length&&<p>当天还没有安排。</p>}
    <ol className="schedule-list">{events.map((item,i)=><li key={i} data-conflict={item.warning}>
      <time>{item.time===null?'待定':clock(item.time)}</time><span><b>{item.title}</b><small>{item.detail}</small></span>
    </li>)}</ol>
    <footer><button disabled={!index} onClick={()=>changeDay(index-1)}>上一天</button>
      <button disabled={index===p.days.length-1} onClick={()=>changeDay(index+1)}>下一天<ArrowRight size={14}/></button></footer>
  </>;
}
