import { useState } from 'react';
import { BedDouble, ChevronDown, Crosshair, MapPinPlus, Milestone, X } from 'lucide-react';
import type { Coordinate, DestinationRole } from '@travelmap/shared-types';
import { usePlacesStore } from '../../stores/places-store';
import { pointName } from '../../services/point-name';

export function MapSelectionPopup({point}:{point:Coordinate<'WGS84'>}) {
  const [name,setName]=useState<string>();
  const s=usePlacesStore();
  const selection=s.temporarySelection;
  const address=selection?.result?.address;
  const nearby=selection?.result?.nearby ?? [];
  const coordinates=`${point.longitude.toFixed(5)}°, ${point.latitude.toFixed(5)}°`;
  const limit=s.customPlaces.length>=200;
  const suggestion=pointName(selection?.result,s.customPlaces);
  const confirm=(role:DestinationRole)=>s.addCustom(name?.trim()||suggestion,point,role);

  return <section className="selection-menu" aria-label="地图选点"
    onClick={e=>e.stopPropagation()} onPointerDown={e=>e.stopPropagation()}
    onMouseDown={e=>e.stopPropagation()} onTouchStart={e=>e.stopPropagation()}
    onDoubleClick={e=>e.stopPropagation()} onWheel={e=>e.stopPropagation()}>
    <div className="selection-heading">
      <Crosshair size={17}/><h3>地图选点</h3>
      <span>第 {s.days.findIndex(d=>d.id===s.activeDayId)+1} 天</span>
      <button aria-label="取消选点" title="取消选点" onClick={s.cancelSelection}><X size={17}/></button>
    </div>
    <details className="selection-location">
      <summary aria-label="位置详情">
        <span aria-live="polite">{address||coordinates}</span>
        {selection?.addressStatus==='ready'&&<small>© 高德地图</small>}
        <ChevronDown size={15}/>
      </summary>
      <div>
        {address&&<p>{coordinates} · WGS84</p>}
        {!address&&<p>WGS84 · {selection?.addressStatus==='loading'?'正在查询地址…':selection?.message||'暂无详细地址'}</p>}
        {nearby.length>0&&<p>附近 · {nearby.map(p=>p.name).join('、')}</p>}
        {selection?.addressStatus==='error'&&<button className="retry-address" onClick={()=>s.beginSelection(point)}>重试地址查询</button>}
      </div>
    </details>
    {limit?<p role="alert">自定义地点已达 200 个上限</p>:
      <form onSubmit={e=>{e.preventDefault();confirm('visit');}}>
        <input aria-label="自定义地点名称" placeholder="地点名称（选填）" maxLength={80}
          value={name??(selection?.addressStatus==='loading'?'':suggestion)} onChange={e=>setName(e.target.value)}
          onFocus={e=>{if(name===undefined)e.target.select();}}
          onKeyDown={e=>{if(e.key!=='Escape')e.stopPropagation();}}/>
        <div className="selection-actions">
          <button type="submit" aria-label="添加为自定义目的地"><MapPinPlus size={16}/>目的地</button>
          <button type="button" aria-label="添加为途经点" onClick={()=>confirm('waypoint')}><Milestone size={16}/>途经点</button>
          <button type="button" aria-label="设置为住宿地点" onClick={()=>confirm('lodging')}><BedDouble size={16}/>住宿</button>
        </div>
      </form>}
  </section>;
}
