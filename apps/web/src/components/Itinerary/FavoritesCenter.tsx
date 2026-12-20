import {useState} from 'react';
import {ImportRouteButton} from './ImportRoute';
import {SharedRoutes} from './SharedRoutes';
import {Star} from 'lucide-react';
import {CountedHeading} from './CountedHeading';
import {PlanningGuide} from './PlanningGuide';
import {stopDay} from '../../services/trip-days';
import {showSaveGuide} from '../SaveGuide';
import {CustomPlaceActions} from '../PlaceDetail/CustomPlaceActions';
import {FavoriteFilterBar} from './FavoriteFilterBar';
import {emptyFilters,useFavoritesStore,placeRegion,sortFavorites} from '../../stores/favorites-store';
import {useRouteLibrary} from '../../stores/route-library-store';
import {usePlacesStore} from '../../stores/places-store';
import {useMapStore} from '../../stores/map-store';
import {categories,withCatalogImage} from '../../services/places';
import type {Place} from '@travelmap/shared-types';

function prepare(place:Place){
  if(usePlacesStore.getState().readOnly)useRouteLibrary.getState().returnToDraft();
  const s=usePlacesStore.getState();if(place.source==='user'&&!s.customPlaces.some(p=>p.id===place.id))usePlacesStore.setState({customPlaces:[...s.customPlaces,place]});else if(place.source==='amap')s.rememberOnline(place);
}
export function FavoritesCenter(){
  const s=useFavoritesStore(),p=usePlacesStore(),f=s.placeFilters;
  const {bookmarks,viewingShared}=useRouteLibrary();
  const [routes,setRoutes]=useState(p.planTarget==='shared-routes'||viewingShared&&bookmarks.length>0);
  const regions=[...new Set(s.places.map(x=>placeRegion(x.place)))].sort();
  const records=sortFavorites(s.places.filter(x=>x.place.name.toLocaleLowerCase().includes(f.query.toLocaleLowerCase())&&(!f.region||placeRegion(x.place)===f.region)&&(!f.category||x.place.category===f.category)),f.sort,x=>x.place.name,x=>x.favoritedAt);
  const locate=(place:Place,exit:boolean)=>{prepare(place);const current=usePlacesStore.getState();if(exit)current.setTab('explore');current.select(place.id,true);if(window.innerWidth<=760)useMapStore.setState({panelOpen:false});};
  return <section className="favorites-center" aria-label={routes?'路线收藏':'地点收藏'}>
    <div className="section-heading">
      <CountedHeading title={routes?'路线收藏':'地点收藏'} count={routes?bookmarks.length:s.places.length}/>
      {routes&&<ImportRouteButton compact/>}
    </div>
    <div className="collection-switch" role="group" aria-label="收藏分类">
      <button aria-pressed={!routes} onClick={()=>setRoutes(false)}>地点收藏</button>
      <button aria-pressed={routes} onClick={()=>setRoutes(true)}>路线收藏</button>
    </div>
    {routes?<SharedRoutes/>:<>
    <div aria-label="地点收藏">{!!s.places.length&&<FavoriteFilterBar kind="places" regions={regions}/>}
    {(s.message||s.error)&&<p aria-live="polite">{s.error||s.message}</p>}
    {!s.places.length?<PlanningGuide section="favorites"/>:!records.length&&<div className="empty-places">没有符合条件的收藏地点
      <button onClick={()=>s.setFilters('places',emptyFilters())}>清除筛选</button></div>}
    {records.map(record=>{const place=withCatalogImage(record.place);
      const added=!p.readOnly&&p.stops.some(stop=>stop.placeId===place.id&&stopDay(stop)===p.activeDayId);
      return <article className="saved-place-card" key={record.id} data-place-id={place.id} onClick={e=>{if(!(e.target as HTMLElement).closest('button,a,input,select,form'))locate(place,false);}}>{place.image?<><img loading="lazy" decoding="async" src={place.image.url} alt={place.name} onError={e=>{e.currentTarget.hidden=true;}}/><small><a href={place.image.sourceUrl} target="_blank" rel="noreferrer">{place.image.author}</a> · <a href={place.image.licenseUrl} target="_blank" rel="noreferrer">{place.image.license}</a> · 显示裁剪</small></>:null}
        <div className="saved-place-body">
          <h3>{place.name}<button aria-label="取消收藏" title="取消收藏" onClick={()=>s.remove(place.id)}><Star size={17} fill="currentColor"/></button></h3>
          <p className="place-meta">{place.address} · {categories[place.category].name}</p>
          {place.description&&<p className="place-summary" title={place.description}>{place.description}</p>}
          <small>{record.favoritedAt?new Date(record.favoritedAt).toLocaleDateString('zh-CN')+' 收藏':'收藏时间未记录'}</small>
          <div className="saved-place-actions">
          <button className="favorite-add" disabled={added} onClick={e=>{
        const from=e.currentTarget.getBoundingClientRect();
        prepare(place);const current=usePlacesStore.getState();current.addStop(place.id);
        if(usePlacesStore.getState().stops.length>current.stops.length)showSaveGuide('stop',from);
      }}>{added?`已加入第 ${p.days.findIndex(day=>day.id===p.activeDayId)+1} 天`:'加入当前旅行'}</button>
          <button onClick={()=>locate(place,false)}>查看详情</button>
          <button aria-label="在地图上定位" onClick={()=>locate(place,true)}>地图定位</button>
          </div>{p.customPlaces.some(x=>x.id===place.id)&&<CustomPlaceActions place={place}/>}</div></article>;})}</div>
    </>}
  </section>;
}
