import { tripPlaces } from '../../services/trip-catalog';
import { useState } from 'react';
import { Crosshair, X } from 'lucide-react';
import type { Coordinate, DestinationRole } from '@travelmap/shared-types';
import { usePlacesStore } from '../../stores/places-store';
import { seedPlaces, LocalPlaceProvider } from '../../services/places';
export function MapSelectionPopup({point}:{point:Coordinate<'WGS84'>}) {
  const [name,setName]=useState('自定义地点');const s=usePlacesStore();
  const nearest=new LocalPlaceProvider(tripPlaces(s)).nearby(point)[0];
  const selection=s.temporarySelection;
  const confirm=(role:DestinationRole)=>s.addCustom(name,point,role);
  return <section className="selection-menu" aria-label="地图选点" onClick={e=>e.stopPropagation()} onPointerDown={e=>e.stopPropagation()} onMouseDown={e=>e.stopPropagation()} onTouchStart={e=>e.stopPropagation()} onDoubleClick={e=>e.stopPropagation()} onWheel={e=>e.stopPropagation()}>
    <button className="close-card" aria-label="关闭坐标" onClick={s.cancelSelection}><X size={17}/></button>
    <h3><Crosshair size={18}/>地图选点</h3><p className="selection-coordinates">{point.longitude.toFixed(5)}°, {point.latitude.toFixed(5)}° <small>WGS84</small></p>
    <p className="selection-address" aria-live="polite">地址：{selection?.addressStatus==='loading'?'正在查询…':selection?.addressStatus==='ready'?(selection.result?.address||'此位置暂无详细地址'):selection?.message||'地址暂不可用'}</p>
    {selection?.addressStatus==='error'&&<button className="retry-address" onClick={()=>s.beginSelection(point)}>重试地址查询</button>}
    {selection?.result?.nearby.length?<p className="selection-nearby">附近地点：{selection.result.nearby.map(p=>p.name).join('、')}</p>:<p className="selection-nearby">{nearest?`最近已收录：${nearest.place.name}（直线 ${nearest.distance.toFixed(1)} km）`:'200 km 内暂无已收录地点'}</p>}
    {selection?.addressStatus==='ready'&&<small className="selection-footnote">地址及附近地点 © 高德地图</small>}
    <label>地点名称<input aria-label="自定义地点名称" maxLength={80} value={name} onChange={e=>setName(e.target.value)}/></label>
    <div className="selection-actions"><button disabled={!name.trim()||s.customPlaces.length>=200} onClick={()=>confirm('visit')}>添加为自定义目的地</button><button disabled={!name.trim()||s.customPlaces.length>=200} onClick={()=>confirm('waypoint')}>添加为途经点</button><button disabled={!name.trim()||s.customPlaces.length>=200} onClick={()=>confirm('lodging')}>设置为住宿地点</button><button onClick={s.cancelSelection}>取消选点</button></div>
    <small className="selection-footnote">确认后加入第 {s.days.findIndex(d=>d.id===s.activeDayId)+1} 天；确认前不会加入行程。{s.customPlaces.length>=200?'已达 200 个自定义地点上限。':''}</small>
  </section>;
}
