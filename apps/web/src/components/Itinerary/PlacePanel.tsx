import {FavoritesCenter} from './FavoritesCenter';
import { TripHeader } from './TripHeader';
import { RouteOverview } from './RouteOverview';
import { tripPlaces } from '../../services/trip-catalog';
import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, GripVertical, Heart, MapPin, Trash2, X } from 'lucide-react';
import { usePlacesStore } from '../../stores/places-store';
import { useMapStore } from '../../stores/map-store';
import { seedPlaces, categories, LocalPlaceProvider } from '../../services/places';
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
  const codes=new Map(displays.map(d=>[d.id,d.displayCode]));
  const source=new LocalPlaceProvider(places);
  const nearby=s.nearbyPoint?source.nearby(s.nearbyPoint,s.selectedId??undefined):null;
  const filtered=nearby?nearby.map(x=>x.place):places.filter(p=>(s.category==='all'||p.category===s.category)&&(s.tab!=='favorites'||s.favorites.includes(p.id)));
  const select=(id:string)=>{s.select(id,true);if(window.innerWidth<=760)useMapStore.setState({panelOpen:false});};
  if(s.tab==='routes'||s.tab==='favorites')return <FavoritesCenter/>;
  if(s.tab==='plan'&&s.routeViewMode==='overview')return <><TripHeader/><TripDays/><RouteOverview/></>;
  if(s.tab==='plan')return <section className="places-section" aria-label="行程地点"><TripHeader/><div className="section-heading"><h2>我的行程 <span className="count-pill">{currentStops.length}</span></h2><span>本机自动保存</span></div><TripDays/><p className="panel-description">拖动调整顺序，或使用上下箭头。地图编号同步更新。</p>
    {currentStops.length===0?<div className="empty-places"><MapPin size={28}/><p>你的下一站，在哪里？</p><small>点击地图气泡，加入第一个地点。</small><button onClick={()=>s.setTab('explore')}>去探索景点 →</button></div>:<ol className="itinerary-list">{currentStops.map((stop,i)=>{const p=places.find(p=>p.id===stop.placeId)!;return <li key={p.id} data-place-id={p.id} className={s.selectedId===p.id?'is-selected':''} draggable={!s.readOnly} onDragStart={e=>{setDragged(p.id);e.dataTransfer.setData('text/plain',p.id);e.dataTransfer.effectAllowed='move';}} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();if(dragged)s.moveStop(dragged,i);setDragged(null);}} onDragEnd={()=>setDragged(null)}><span className="stop-drag-handle" draggable={!s.readOnly} title="拖动调整顺序"><GripVertical size={13}/></span><span className={`stop-number ${placeOrigin(p)}`}>{codes.get(p.id)}</span><div className="stop-main"><button className="stop-title" onClick={()=>select(p.id)}>{p.name}<small>{stop.role==='lodging'?'住宿':stop.role==='waypoint'?'途经点':categories[p.category].name}</small></button>{!s.readOnly&&s.days.length>1&&<select className="stop-day-move" aria-label={`移动${p.name}到其他日期`} value="" onChange={e=>s.moveStopToDay(p.id,e.target.value)}><option value="" disabled>移动到其他日期…</option>{s.days.filter(day=>day.id!==s.activeDayId).map(day=>{const exists=s.stops.some(stop=>stop.placeId===p.id&&stopDay(stop)===day.id);return <option key={day.id} value={day.id} disabled={exists}>{dayLabel(s.days.findIndex(d=>d.id===day.id),s.startDate)}{exists?'（已有此地点）':''}</option>;})}</select>}</div><div className="stop-tools"><button aria-label={`上移${p.name}`} disabled={s.readOnly||i===0} onClick={()=>s.moveStop(p.id,i-1)}><ArrowUp size={13}/></button><button aria-label={`下移${p.name}`} disabled={s.readOnly||i===currentStops.length-1} onClick={()=>s.moveStop(p.id,i+1)}><ArrowDown size={13}/></button><button disabled={s.readOnly} aria-label={`移除${p.name}`} onClick={()=>s.removeStop(p.id)}><Trash2 size={13}/></button></div></li>;})}</ol>}
    <RoutePanel/></section>;
  return <section className="places-section" aria-label="探索景点"><div className="section-heading"><h2>{nearby?'附近已收录地点':'精选景点'} <span className="count-pill">{filtered.length}</span></h2>{nearby?<button aria-label="关闭附近地点" onClick={()=>s.showNearby(null)}><X size={14}/></button>:<span>真实坐标</span>}</div>
    {nearby?<p className="panel-description">200 km 内已收录地点，按直线距离排序，不代表驾车距离。</p>:<label className="category-filter">景点分类<select aria-label="景点分类" value={s.category} onChange={e=>s.setCategory(e.target.value as PlaceCategory|'all')}><option value="all">全部类别</option>{Object.entries(categories).map(([id,c])=><option key={id} value={id}>{c.name}</option>)}</select></label>}
    <div className="poi-list">{filtered.map(place=><div key={place.id} className="poi-list-item" data-place-id={place.id}><button className={`poi-row ${s.selectedId===place.id?'is-selected':''}`} onClick={()=>select(place.id)}><span className="poi-category-icon" style={{color:categories[place.category].color}}>{categories[place.category].icon}</span><span><strong>{place.name}</strong><small>{place.address}{nearby?` · 直线 ${nearby.find(x=>x.place.id===place.id)!.distance.toFixed(1)} km`:''}</small></span>{s.favorites.includes(place.id)&&<Heart size={12} fill="currentColor"/>}{currentStops.some(x=>x.placeId===place.id)&&<span className={`in-plan ${placeOrigin(place)}`}>{codes.get(place.id)}</span>}</button><CustomPlaceActions place={place}/></div>)}</div>
    {!filtered.length&&<div className="empty-places"><Heart size={25}/><p>{nearby?'附近暂无已收录地点':'此类别暂未收录地点'}</p><small>可尝试其他分类，或在地图上手动选点。</small></div>}
    <p className="catalog-note">已收录 {seedPlaces.length} 个资料核验地点 · 顶部搜索可查询高德地点</p>
  </section>;
}

