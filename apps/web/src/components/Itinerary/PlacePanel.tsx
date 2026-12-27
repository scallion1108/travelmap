import {showSaveGuide} from '../SaveGuide';
import {ChevronRight,Minus,Plus,Star} from 'lucide-react';
import {CountedHeading} from './CountedHeading';
import {PlansCenter} from './PlansCenter';
import {DraftsCenter} from './FavoriteRoutes';
import {FavoritesCenter} from './FavoritesCenter';
import { TripHeader } from './TripHeader';
import {FlightItinerary} from './FlightItinerary';
import { RouteOverview } from './RouteOverview';
import { tripPlaces } from '../../services/trip-catalog';
import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, GripVertical, Heart, MapPin, Trash2, X } from 'lucide-react';
import { usePlacesStore } from '../../stores/places-store';
import { useMapStore } from '../../stores/map-store';
import { categories, LocalPlaceProvider } from '../../services/places';
import { destinationDisplays, placeOrigin } from '../../services/destination-display';
import type { PlaceCategory } from '@travelmap/shared-types';
import { CustomPlaceActions } from '../PlaceDetail/CustomPlaceActions';
import { TripDays } from './TripDays';
import { stopsForDay,stopDay,dayLabel } from '../../services/trip-days';
import { RoutePanel } from './RoutePanel';
export function PlacePanel() {
  const s=usePlacesStore(), [dragged,setDragged]=useState<string|null>(null);
  const places=useMemo(()=>tripPlaces(s),[s.customPlaces,s.onlinePlaces,s.snapshotPlaces,s.favorites]);
  const displays=destinationDisplays(s.stops,places,s.activeDayId);
  const currentStops=stopsForDay(s.stops,s.activeDayId);
  const day=s.days.findIndex(d=>d.id===s.activeDayId)+1;
  const codes=new Map(displays.map(d=>[d.id,d.displayCode]));
  const source=new LocalPlaceProvider(places);
  const nearby=s.nearbyPoint?source.nearby(s.nearbyPoint,s.selectedId??undefined):null;
  const filtered=nearby?nearby.map(x=>x.place):places.filter(p=>(s.category==='all'||p.category===s.category)&&(s.tab!=='favorites'||s.favorites.includes(p.id)));
  const select=(id:string)=>{s.select(id,true);if(window.innerWidth<=760)useMapStore.setState({panelOpen:false});};
  if(s.tab==='plans')return <PlansCenter/>;
  if(s.tab==='routes')return <DraftsCenter/>;
  if(s.tab==='favorites')return <FavoritesCenter/>;
  if(s.tab==='plan'&&s.routeViewMode==='overview')return <section aria-label="路线总览"><TripHeader/><TripDays/><RouteOverview/>{!!s.flights.length&&<FlightItinerary/>}</section>;
  if(s.tab==='plan')return <section className="places-section" aria-label="行程地点"><TripHeader/><TripDays/><div className="section-heading"><CountedHeading title="当天地点" count={currentStops.length}/>{!!currentStops.length&&!s.readOnly&&<span>拖动排序</span>}</div>
    {currentStops.length===0?<div className="empty-places"><MapPin size={28}/><p>当天还没有地点</p><button onClick={()=>s.setTab('explore')}>去探索景点 →</button></div>:<ol className="itinerary-list">{currentStops.map((stop,i)=>{const p=places.find(p=>p.id===stop.placeId)!;return <li key={p.id} data-place-id={p.id} className={s.selectedId===p.id?'is-selected':''} draggable={!s.readOnly} onDragStart={e=>{setDragged(p.id);e.dataTransfer.setData('text/plain',p.id);e.dataTransfer.effectAllowed='move';}} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();if(dragged)s.moveStop(dragged,i);setDragged(null);}} onDragEnd={()=>setDragged(null)}><span className="stop-drag-handle" draggable={!s.readOnly} title="拖动调整顺序"><GripVertical size={13}/></span><span className={`stop-number ${placeOrigin(p)}`}>{codes.get(p.id)}</span><div className="stop-main"><button className="stop-title" onClick={()=>select(p.id)}>{p.name}<small>{stop.role==='lodging'?(stop.stay?'住宿 · '+stop.stay.rooms+' 间':'住宿'):stop.role==='waypoint'?'途经点':p.category==='hotel'?'目的地':categories[p.category].name}</small></button>{!s.readOnly&&s.days.length>1&&<select className="stop-day-move" aria-label={`移动${p.name}到其他日期`} value="" onChange={e=>s.moveStopToDay(p.id,e.target.value)}><option value="" disabled>移动到其他日期…</option>{s.days.filter(day=>day.id!==s.activeDayId).map(day=>{const exists=s.stops.some(stop=>stop.placeId===p.id&&stopDay(stop)===day.id);return <option key={day.id} value={day.id} disabled={exists}>{dayLabel(s.days.findIndex(d=>d.id===day.id),s.startDate)}{exists?'（已有此地点）':''}</option>;})}</select>}</div><div className="stop-tools"><button aria-label={`上移${p.name}`} disabled={s.readOnly||i===0} onClick={()=>s.moveStop(p.id,i-1)}><ArrowUp size={13}/></button><button aria-label={`下移${p.name}`} disabled={s.readOnly||i===currentStops.length-1} onClick={()=>s.moveStop(p.id,i+1)}><ArrowDown size={13}/></button><button disabled={s.readOnly} aria-label={`移除${p.name}`} onClick={()=>s.removeStop(p.id)}><Trash2 size={13}/></button></div></li>;})}</ol>}
    {!!s.flights.length&&<FlightItinerary/>}<RoutePanel/></section>;
  return <section className="places-section" aria-label="探索景点"><div className="section-heading"><CountedHeading title={nearby?'附近已收录地点':'精选景点'} count={filtered.length}/>{nearby?<button aria-label="关闭附近地点" onClick={()=>s.showNearby(null)}><X size={14}/></button>:
      !s.readOnly&&(currentStops.length?<button className="day-progress" onClick={()=>s.setTab('plan')}>第 {day} 天 · {currentStops.length} 站<ChevronRight size={14}/></button>:
        <span className="day-add-hint"><Plus size={14}/> 加入第 {day} 天</span>)}</div>
    {nearby?<p className="panel-description">200 公里内 · 按直线距离排序</p>:<label className="category-filter">景点分类<select aria-label="景点分类" value={s.category} onChange={e=>s.setCategory(e.target.value as PlaceCategory|'all')}><option value="all">全部类别</option>{Object.entries(categories).map(([id,c])=><option key={id} value={id}>{c.name}</option>)}</select></label>}
    <div className="poi-list">{filtered.map(place=><div key={place.id} className="poi-list-item" data-place-id={place.id}><button className={`poi-row ${s.selectedId===place.id?'is-selected':''}`} onClick={()=>select(place.id)}><span className="poi-category-icon" style={{color:categories[place.category].color}}>{categories[place.category].icon}</span><span><strong>{place.name}</strong><small>{place.address}{nearby?` · 直线 ${nearby.find(x=>x.place.id===place.id)!.distance.toFixed(1)} km`:''}</small></span>{s.favorites.includes(place.id)&&<Star size={13} fill="currentColor"/>}{currentStops.some(x=>x.placeId===place.id)&&<span className={`in-plan ${placeOrigin(place)}`}>{codes.get(place.id)}</span>}</button>
      {!s.readOnly&&(codes.has(place.id)?
        <button className="quick-add quick-remove" aria-label={`从第 ${day} 天移除${place.name}`} title={`从第 ${day} 天移除`} onClick={()=>s.removeStop(place.id)}><Minus size={17}/></button>:
        <button className="quick-add" aria-label={`第 ${day} 天添加${place.name}`} title={`加入第 ${day} 天`} onClick={e=>{
        const from=e.currentTarget.getBoundingClientRect();
        s.addStop(place.id,'visit',true);
        if(usePlacesStore.getState().stops.length>s.stops.length)showSaveGuide('stop',from);
      }}><Plus size={17}/></button>)}
      <CustomPlaceActions place={place}/></div>)}</div>
    {!filtered.length&&<div className="empty-places"><Heart size={25}/><p>{nearby?'附近暂无已收录地点':'此类别暂未收录地点'}</p><small>换个分类或在地图上选点</small></div>}
  </section>;
}

