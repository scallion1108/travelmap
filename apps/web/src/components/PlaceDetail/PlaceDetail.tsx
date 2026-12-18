import {showSaveGuide} from '../SaveGuide';
import {useFavoritesStore} from '../../stores/favorites-store';
import { tripPlaces } from '../../services/trip-catalog';
import { useState } from 'react';
import { Star, Plus, X, Check, Mountain, MapPin, Navigation } from 'lucide-react';
import type { Place } from '@travelmap/shared-types';
import { categories } from '../../services/places';
import { usePlacesStore } from '../../stores/places-store';
import { useMapStore } from '../../stores/map-store';
import { destinationDisplays } from '../../services/destination-display';
import { seedPlaces } from '../../services/places';
import { stopDay } from '../../services/trip-days';
import { CustomPlaceActions } from './CustomPlaceActions';
export function PlaceDetail({place}:{place:Place}) {
  const feedback=useFavoritesStore(),s=usePlacesStore(),p_readOnly=s.readOnly,[failed,setFailed]=useState(false);
  const added=s.stops.some(x=>x.placeId===place.id&&stopDay(x)===s.activeDayId),favorite=s.favorites.includes(place.id),category=categories[place.category];
  const display=destinationDisplays(s.stops,tripPlaces(s),s.activeDayId).find(d=>d.id===place.id);
  return <section className="place-detail popover" aria-label="景点详情" onClick={e=>e.stopPropagation()} onPointerDown={e=>e.stopPropagation()} onMouseDown={e=>e.stopPropagation()} onTouchStart={e=>e.stopPropagation()} onDoubleClick={e=>e.stopPropagation()} onWheel={e=>e.stopPropagation()}>
    <button className="detail-close" aria-label="关闭景点详情" onClick={()=>s.select(null)}><X size={18}/></button>
    {place.image&&!failed?<><img decoding="async" className="place-photo" src={place.image.url} alt={`${place.name}风景`} onError={()=>setFailed(true)}/><div className="photo-credit"><a href={place.image.sourceUrl} target="_blank" rel="noreferrer">{place.image.author}</a> · <a href={place.image.licenseUrl} target="_blank" rel="noreferrer">{place.image.license}</a> · 显示裁剪</div></>:<div className={`place-placeholder ${place.category}`}><Mountain size={52} strokeWidth={1}/><span>{failed?'图片暂时无法加载':'暂无已授权照片'}</span></div>}
    <div className="detail-body"><span className="category-tag" style={{color:category.color}}>{category.icon} {category.name}</span>{display&&<span className={`destination-code ${display.origin}`} aria-label={`地点编号 ${display.displayCode}`}>{display.displayCode}</span>}<h2>{place.name}</h2><p className="place-address"><MapPin size={13}/>{place.address}</p><p className="place-description">{place.description}</p>
      <p className="trip-detail-day">当前安排：第 {s.days.findIndex(d=>d.id===s.activeDayId)+1} 天</p><div className="place-actions"><button className="add-place" disabled={p_readOnly||added} onClick={e=>{
        const from=e.currentTarget.getBoundingClientRect();s.addStop(place.id);
        if(usePlacesStore.getState().stops.length>s.stops.length)showSaveGuide('stop',from);
      }}>{added?<Check size={16}/>:<Plus size={16}/>} {added?'已加入行程':'加入行程'}</button><button className={`favorite-button ${favorite?'saved':''}`} aria-label={favorite?'取消收藏':'收藏景点'} aria-pressed={favorite} onClick={e=>{
        const from=e.currentTarget.getBoundingClientRect();
        s.toggleFavorite(place.id);
        if(!favorite&&useFavoritesStore.getState().places.some(f=>f.destinationId===place.id))showSaveGuide('place',from);
      }}><Star size={18} fill={favorite?'currentColor':'none'}/></button></div>
      {(feedback.message||feedback.error)&&<p aria-live="polite" className="library-feedback">{feedback.error||feedback.message}</p>}
      <button className="nearby-button" onClick={()=>{s.showNearby(place.coordinate);useMapStore.setState({panelOpen:true});}}><Navigation size={14}/>查看附近已收录地点</button>
      <CustomPlaceActions place={place}/>
      {(place.source==='amap'||place.addressProvider==='amap')&&<p className="online-source">{place.source==='amap'?'地点资料 © 高德地图 · 地图坐标为近似转换值':'地址 © 高德地图 · 位置保持用户选点坐标'}</p>}
      {place.source==='OpenStreetMap'&&<p className="online-source">© OpenStreetMap 贡献者 · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">ODbL</a></p>}
      <div className="source-note">{place.coordinateRole==='representative'?'地点代表坐标，非已核验的驾车入口。':'用户地图选点，未核验道路可达性。'}<br/>{place.coordinate.longitude.toFixed(5)}, {place.coordinate.latitude.toFixed(5)} · WGS84<br/>{place.sourceUrl?<a href={place.sourceUrl} target="_blank" rel="noreferrer">来源：{place.source} ↗</a>:place.source==='amap'?'来源：高德地图':'来源：用户选点'} · 更新 {place.updatedAt.slice(0,10)}</div>
    </div>
  </section>;
}
