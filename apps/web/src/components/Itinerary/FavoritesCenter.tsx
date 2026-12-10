import {CustomPlaceActions} from '../PlaceDetail/CustomPlaceActions';
import {FavoriteFilterBar} from './FavoriteFilterBar';
import {useFavoritesStore,placeRegion,sortFavorites} from '../../stores/favorites-store';
import {useRouteLibrary} from '../../stores/route-library-store';
import {usePlacesStore} from '../../stores/places-store';
import {useMapStore} from '../../stores/map-store';
import {categories,withCatalogImage} from '../../services/places';
import {FavoriteRoutes} from './FavoriteRoutes';
import type {Place} from '@travelmap/shared-types';

function prepare(place:Place){
  if(usePlacesStore.getState().readOnly)useRouteLibrary.getState().returnToDraft();
  const s=usePlacesStore.getState();if(place.source==='user'&&!s.customPlaces.some(p=>p.id===place.id))usePlacesStore.setState({customPlaces:[...s.customPlaces,place]});else if(place.source==='amap')s.rememberOnline(place);
}
export function FavoritesCenter(){
  const s=useFavoritesStore(),p=usePlacesStore(),library=useRouteLibrary(),f=s.placeFilters;
  const regions=[...new Set(s.places.map(x=>placeRegion(x.place)))].sort();
  const records=sortFavorites(s.places.filter(x=>x.place.name.toLocaleLowerCase().includes(f.query.toLocaleLowerCase())&&(!f.region||placeRegion(x.place)===f.region)&&(!f.category||x.place.category===f.category)),f.sort,x=>x.place.name,x=>x.favoritedAt);
  const locate=(place:Place,exit:boolean)=>{prepare(place);const current=usePlacesStore.getState();if(exit)current.setTab('explore');current.select(place.id,true);if(window.innerWidth<=760)useMapStore.setState({panelOpen:false});};
  return <section className="favorites-center" aria-label="我的收藏中心"><h2>我的收藏</h2><div className="favorite-tabs" role="tablist" aria-label="收藏分类"><button role="tab" aria-selected={s.activeTab==='places'} onClick={()=>s.setTab('places')}>地点收藏（{s.places.length}）</button><button role="tab" aria-selected={s.activeTab==='routes'} onClick={()=>s.setTab('routes')}>路线收藏（{library.favorites.length}）</button></div>
    <div role="tabpanel" aria-label="地点收藏" hidden={s.activeTab!=='places'}><FavoriteFilterBar kind="places" regions={regions}/>{(s.message||s.error)&&<p aria-live="polite">{s.error||s.message}</p>}{!records.length&&<p className="empty-places">{s.places.length?'没有符合条件的收藏地点':'还没有收藏地点，点击地点详情中的星标即可收藏。'}</p>}
    {records.map(record=>{const place=withCatalogImage(record.place);return <article className="saved-place-card" key={record.id} data-place-id={place.id} onClick={e=>{if(!(e.target as HTMLElement).closest('button,a,input,select,form'))locate(place,false);}}>{place.image?<><img loading="lazy" decoding="async" src={place.image.url} alt={place.name} onError={e=>{e.currentTarget.hidden=true;}}/><small><a href={place.image.sourceUrl} target="_blank" rel="noreferrer">{place.image.author}</a> · <a href={place.image.licenseUrl} target="_blank" rel="noreferrer">{place.image.license}</a> · 显示裁剪</small></>:<div className="empty-thumbnail">{categories[place.category].icon} {categories[place.category].name}</div>}<div className="saved-place-body"><h3>{place.name}<button aria-label={`取消收藏${place.name}`} onClick={()=>s.remove(place.id)}>★</button></h3><p>{place.address} · {categories[place.category].name}</p><p>{place.description||'暂无简介'}</p><small>{record.favoritedAt?`收藏于 ${new Date(record.favoritedAt).toLocaleDateString('zh-CN')}`:'旧收藏 · 收藏时间未记录'}</small><div><button onClick={()=>locate(place,false)}>查看详情</button><button onClick={()=>locate(place,true)}>在地图上定位</button><button onClick={()=>{prepare(place);usePlacesStore.getState().addStop(place.id);}}>加入当前旅行</button><button onClick={()=>s.remove(place.id)}>取消收藏</button></div>{p.customPlaces.some(x=>x.id===place.id)&&<CustomPlaceActions place={place}/>}</div></article>;})}</div>
    <div role="tabpanel" aria-label="路线收藏" hidden={s.activeTab!=='routes'}><FavoriteRoutes/></div>
  </section>;
}
