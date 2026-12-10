import {FavoriteFilterBar} from './FavoriteFilterBar';
import {useFavoritesStore,placeRegion,sortFavorites} from '../../stores/favorites-store';
import {useState} from 'react';
import {useRouteLibrary,type TripSnapshot} from '../../stores/route-library-store';
import {tripPlaces} from '../../services/trip-catalog';
import {dayColor} from '../../services/trip-days';
import {formatDistance,formatDuration} from './RoutePanel';
export function RouteThumbnail({snapshot}:{snapshot:TripSnapshot}){
  const lines=snapshot.trip.days.map((day,i)=>({color:dayColor(day,i),segments:snapshot.cache[day.id]?.route.segments.filter(s=>s.status==='ready')??[]}));const points=lines.flatMap(l=>l.segments.flatMap(s=>s.geometry));
  if(!points.length)return <div className="route-thumbnail empty-thumbnail">{snapshot.trip.days.length} 天 · 旅行路线</div>;
  const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]),minX=xs.reduce((a,b)=>Math.min(a,b),Infinity),maxX=xs.reduce((a,b)=>Math.max(a,b),-Infinity),minY=ys.reduce((a,b)=>Math.min(a,b),Infinity),maxY=ys.reduce((a,b)=>Math.max(a,b),-Infinity),scale=Math.min(270/Math.max(maxX-minX,.0001),90/Math.max(maxY-minY,.0001));
  return <svg className="route-thumbnail" viewBox="0 0 300 120" role="img" aria-label="收藏路线道路缩略图"><rect width="300" height="120" fill="#ecf2e9"/>{lines.flatMap((line,i)=>line.segments.map((segment,j)=><polyline key={`${i}-${j}`} points={segment.geometry.map(([x,y])=>`${150+(x-(minX+maxX)/2)*scale},${60-(y-(minY+maxY)/2)*scale}`).join(' ')} fill="none" stroke={line.color} strokeWidth="3" strokeLinejoin="round" strokeLinecap="round"/>))}</svg>;
}
export function FavoriteRoutes(){
  const library=useRouteLibrary(),[renaming,setRenaming]=useState<string|null>(null),[name,setName]=useState(''),[deleting,setDeleting]=useState<string|null>(null);
  const filters=useFavoritesStore(s=>s.routeFilters);
  const routeRegions=(f:typeof library.favorites[number])=>[...new Set(f.snapshot.trip.stops.map(stop=>tripPlaces(f.snapshot.trip).find(p=>p.id===stop.placeId)).filter(p=>!!p).map(p=>placeRegion(p!)))];
  const regions=[...new Set(library.favorites.flatMap(routeRegions))].sort();
  const records=sortFavorites(library.favorites.filter(f=>f.favoriteName.toLowerCase().includes(filters.query.toLowerCase())&&(!filters.region||routeRegions(f).includes(filters.region))&&(!filters.days||(()=>{const [min,max]=filters.days.split('-').map(Number);return f.snapshot.trip.days.length>=min&&f.snapshot.trip.days.length<=max;})())),filters.sort,f=>f.favoriteName,f=>f.favoritedAt);
  return <section className="favorite-routes" aria-label="我的路线收藏"><FavoriteFilterBar kind="routes" regions={regions}/><p>完整旅行快照，仅保存在此浏览器。</p>{library.error&&<p role="alert">{library.error}</p>}{library.message&&<p aria-live="polite">{library.message}</p>}
    {!records.length&&<p className="empty-places">{library.favorites.length?'没有符合条件的收藏路线':'还没有收藏路线。在旅行名称旁点击星标保存。'}</p>}
    {records.map(f=>{const t=f.snapshot.trip,lookup=new Map(tripPlaces(t).map(p=>[p.id,p.name])),stops=t.days.flatMap(day=>t.stops.filter(s=>s.dayId===day.id));return <article className="favorite-route-card" key={f.id} data-favorite-id={f.id}><button className="favorite-route-open" aria-label={`打开收藏路线${f.favoriteName}`} onClick={()=>library.open(f.id)}><RouteThumbnail snapshot={f.snapshot}/><h3>{f.favoriteName}</h3></button><p>{lookup.get(stops[0]?.placeId)||'未设置起点'} → {lookup.get(stops.at(-1)?.placeId??'')||'未设置终点'}</p><p>{t.days.length} 天 · {stops.length} 个目的地安排 · {f.snapshot.statistics.segments?`${formatDistance(f.snapshot.statistics.distance)} · ${formatDuration(f.snapshot.statistics.duration)}`:'道路待计算'}{!f.snapshot.statistics.complete?' · 统计不完整':''}</p><p>途经地点：{stops.map(s=>lookup.get(s.placeId)).filter((name,i,list)=>list.indexOf(name)===i).join(' → ')}</p><small>{t.startDate?`${t.startDate} 至 ${f.snapshot.endDate} · `:''}收藏于 {new Date(f.favoritedAt).toLocaleDateString('zh-CN')}</small>
    <div className="favorite-card-actions"><button onClick={()=>library.open(f.id)}>打开路线</button><button onClick={()=>{setRenaming(f.id);setName(f.favoriteName);}}>修改路线名称</button><button onClick={()=>library.remove(f.id)}>取消收藏</button><button onClick={()=>setDeleting(f.id)}>删除收藏记录</button></div>
    {renaming===f.id&&<form onSubmit={e=>{e.preventDefault();if(name.trim()){library.rename(f.id,name);setRenaming(null);}}}><input aria-label="收藏路线名称" autoFocus maxLength={80} value={name} onChange={e=>setName(e.target.value)}/><button disabled={!name.trim()}>保存名称</button><button type="button" onClick={()=>setRenaming(null)}>取消</button></form>}
    {deleting===f.id&&<div role="group" aria-label="确认删除收藏记录"><p>仅删除这条收藏记录，原旅行计划不变。</p><button onClick={()=>{library.remove(f.id);setDeleting(null);}}>确认删除收藏记录</button><button onClick={()=>setDeleting(null)}>取消</button></div>}
    </article>;})}
    {library.backup&&<button onClick={library.returnToDraft}>返回原行程</button>}
  </section>;
}
