import {CountedHeading} from './CountedHeading';
import {PlanningGuide} from './PlanningGuide';
import {usePlacesStore} from '../../stores/places-store';
import {belongsTo,planNeedsUpdate,sameContent,similarRoute} from '../../services/route-drafts';
import {stopsForDay} from '../../services/trip-days';
import type {FavoriteRoute} from '../../stores/route-library-store';
import {ChevronRight,Ellipsis,FolderPlus,Plus,Route} from 'lucide-react';
import {showSaveGuide} from '../SaveGuide';
import {useTripsStore} from '../../stores/trips-store';
import {FavoriteFilterBar} from './FavoriteFilterBar';
import {emptyFilters,useFavoritesStore,placeRegion,sortFavorites} from '../../stores/favorites-store';
import {useEffect,useRef,useState} from 'react';
import {useRouteLibrary,type TripSnapshot} from '../../stores/route-library-store';
import {tripPlaces} from '../../services/trip-catalog';
import {dayColor} from '../../services/trip-days';
import {formatDistance,formatDuration} from './RoutePanel';
function RouteThumbnail({snapshot}:{snapshot:TripSnapshot}){
  const lines=snapshot.trip.days.map((day,i)=>({color:dayColor(day,i),segments:snapshot.cache[day.id]?.route.segments.filter(s=>s.status==='ready')??[]}));const points=lines.flatMap(l=>l.segments.flatMap(s=>s.geometry));
  if(!points.length)return <span className="route-icon" aria-hidden="true"><Route size={19}/></span>;
  const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]),minX=xs.reduce((a,b)=>Math.min(a,b),Infinity),maxX=xs.reduce((a,b)=>Math.max(a,b),-Infinity),minY=ys.reduce((a,b)=>Math.min(a,b),Infinity),maxY=ys.reduce((a,b)=>Math.max(a,b),-Infinity),scale=Math.min(270/Math.max(maxX-minX,.0001),90/Math.max(maxY-minY,.0001));
  return <svg className="route-thumbnail" viewBox="0 0 300 120" role="img" aria-label="路线道路缩略图"><rect width="300" height="120" fill="#ecf2e9"/>{lines.flatMap((line,i)=>line.segments.map((segment,j)=><polyline key={`${i}-${j}`} points={segment.geometry.map(([x,y])=>`${150+(x-(minX+maxX)/2)*scale},${60-(y-(minY+maxY)/2)*scale}`).join(' ')} fill="none" stroke={line.color} strokeWidth="3" strokeLinejoin="round" strokeLinecap="round"/>))}</svg>;
}
export function RouteCardHeader({snapshot,name,label,onOpen,date,status}:{
  snapshot:TripSnapshot;name:string;label:string;onOpen:()=>void;date?:string;status?:string;
}){
  const {trip,statistics}=snapshot;
  const places=new Map(tripPlaces(trip).map(p=>[p.id,p.name]));
  const stops=trip.days.flatMap(day=>stopsForDay(trip.stops,day.id).map(s=>places.get(s.placeId))).filter(Boolean);
  const itinerary=stops.join(' → ');
  return <>
    <button className="favorite-route-open" aria-label={label+name} onClick={onOpen}>
      <RouteThumbnail snapshot={snapshot}/><h3><span>{name}</span><ChevronRight size={17}/></h3>
    </button>
    {itinerary&&<p className="plan-itinerary" title={itinerary}>{itinerary}</p>}
    <div className="route-facts">
      <span>{trip.days.length} 天 · {trip.stops.length} 站</span>
      {date&&<span>{date}</span>}
      {status&&<strong>{status}</strong>}
    </div>
    {!!statistics.segments&&<div className="route-facts">
      <span>{!statistics.complete&&'已规划 '}{formatDistance(statistics.distance)} · {formatDuration(statistics.duration)}</span>
    </div>}
  </>;
}

export function DraftsCenter(){
  const {favorites,error,message}=useRouteLibrary();
  const trips=useTripsStore();
  const filters=useFavoritesStore(s=>s.routeFilters);
  const regionsFor=(draft:FavoriteRoute)=>{
    const t=draft.snapshot.trip,ids=new Set(t.stops.map(s=>s.placeId));
    return tripPlaces(t).filter(p=>ids.has(p.id)).map(placeRegion);
  };
  const regions=[...new Set(favorites.flatMap(regionsFor))].sort();
  const [min,max]=filters.days.split('-').map(Number);
  const records=sortFavorites(favorites.filter(d=>d.favoriteName.toLowerCase().includes(filters.query.toLowerCase())&&
    (!filters.region||regionsFor(d).includes(filters.region))&&(!filters.days||d.snapshot.trip.days.length>=min&&d.snapshot.trip.days.length<=max)),
    filters.sort,d=>d.favoriteName,d=>d.favoritedAt);
  return <section className="favorites-center plan-library favorite-routes" aria-label="路线草稿">
    <div className="section-heading draft-heading"><CountedHeading title="路线草稿" count={favorites.length}/>
      <button onClick={()=>trips.createPlan('新旅程')}><Plus size={15}/>新建行程</button></div>
    {!!favorites.length&&<FavoriteFilterBar kind="routes" regions={regions}/>}
    {error&&<p role="alert">{error}</p>}{message&&<p role="status">{message}</p>}
    {!favorites.length?<PlanningGuide section="routes"/>:!records.length&&<div className="empty-places">没有符合条件的草稿
      <button onClick={()=>useFavoritesStore.getState().setFilters('routes',emptyFilters())}>清除筛选</button></div>}
    {records.map(d=><DraftCard key={d.id} draft={d}/>)}
  </section>;
}

function DraftCard({draft}:{draft:FavoriteRoute}){
  const {id,favoriteName:name,snapshot}=draft,t=snapshot.trip;
  const isTarget=usePlacesStore(s=>s.planTarget===draft.tripId);
  const card=useRef<HTMLElement>(null);
  useEffect(()=>{if(isTarget)card.current?.scrollIntoView({block:'nearest'});},[isTarget]);
  const library=useRouteLibrary(),trips=useTripsStore(),setTab=usePlacesStore(s=>s.setTab);
  const [action,setAction]=useState<'menu'|'rename'|'delete'|'update'|'review'|null>(null);
  const [title,setTitle]=useState(name);
  const linked=trips.plans.find(plan=>belongsTo(plan,draft));
  const work=trips.plans.find(plan=>plan.trip.tripId===draft.tripId);
  const unsaved=work&&!sameContent(work,snapshot);
  const matches=linked?[]:trips.plans.filter(plan=>plan.sourceFavoriteId&&!plan.sourceTripId&&similarRoute(plan.trip,t));
  const update=linked&&planNeedsUpdate(linked,draft);
  const stops=t.stops;
  function promote(button:HTMLElement,replace?:string){
    const from=button.getBoundingClientRect();
    if(replace?!trips.updatePlan(id,replace):!trips.addFavorite(id))return;
    setTab('plans',draft.tripId);
    showSaveGuide(replace?'update':'plan',from);
  }
  return <article className="favorite-route-card" ref={card} data-target={isTarget} data-draft-id={id}>
    <RouteCardHeader snapshot={snapshot} name={name} label="预览草稿" onOpen={()=>library.open(id)}
      date={new Date(draft.favoritedAt).toLocaleDateString('zh-CN')+' 保存'} status={unsaved?'未保存修改':undefined}/>
    <div className="plan-actions">
      <button className="edit-plan" onClick={()=>trips.editDraft(id)}>继续编辑</button>
      <button className="to-memory" onClick={e=>{
        if(!stops.length){if(trips.editDraft(id))setTab('explore');return;}
        if(update)setAction('update');
        else if(linked)setTab('plans',draft.tripId);
        else if(matches.length)setAction('review');
        else promote(e.currentTarget);
      }}><FolderPlus size={16}/>{!stops.length?'去添加地点':update?'更新旅行计划':linked?'查看旅行计划':'加入旅行计划'}</button>
      <button className="edit-plan" aria-label="更多草稿操作" aria-expanded={action==='menu'} onClick={()=>setAction(action==='menu'?null:'menu')}><Ellipsis size={17}/></button>
    </div>
    {action==='menu'&&<div className="draft-more">
      <button onClick={()=>{setTitle(name);setAction('rename');}}>重命名</button>
      <button onClick={e=>{
        const from=e.currentTarget.getBoundingClientRect();
        if(trips.saveDraft(name.slice(0,74)+' · 副本',id))showSaveGuide('route',from);
      }}>另存为新草稿</button>
      <button onClick={()=>setAction('delete')}>删除草稿</button>
    </div>}
    {action==='rename'&&<form className="draft-prompt" onSubmit={e=>{e.preventDefault();if(trips.renameDraft(id,title))setAction(null);}}>
      <input aria-label="草稿名称" autoFocus maxLength={80} value={title} onChange={e=>setTitle(e.target.value)}/>
      <button disabled={!title.trim()}>保存名称</button><button type="button" onClick={()=>setAction(null)}>取消</button>
    </form>}
    {action==='delete'&&<div className="draft-prompt" role="group" aria-label="删除草稿确认">
      <p>删除草稿「{name}」？编辑进度、计划和相册会保留。</p>
      <button className="danger" onClick={()=>library.remove(id)}>确认删除草稿</button><button onClick={()=>setAction(null)}>取消</button>
    </div>}
    {action==='update'&&linked&&<div className="draft-prompt" role="group" aria-label="更新计划确认">
      <p>用草稿覆盖「{linked.trip.tripName}」？计划中的地点、住宿和预算将被替换，相册不变。</p>
      <button onClick={e=>promote(e.currentTarget,linked.trip.tripId)}>确认更新计划</button><button onClick={()=>setAction(null)}>取消</button>
    </div>}
    {action==='review'&&<div className="draft-prompt" role="group" aria-label="核对相似计划">
      <p>找到相似计划。覆盖将替换行程内容，保留相册关联。</p>
      {matches.map(plan=><button key={plan.trip.tripId} onClick={e=>promote(e.currentTarget,plan.trip.tripId)}>确认覆盖「{plan.trip.tripName}」 · {plan.trip.days.length} 天 · {plan.trip.startDate||'未定日期'}</button>)}
      <button onClick={e=>promote(e.currentTarget)}>作为不同计划加入</button><button onClick={()=>setAction(null)}>取消</button>
    </div>}
  </article>;
}

