import {TripManager} from './TripManager';
import {useEffect,useState} from 'react';
import {Star} from 'lucide-react';
import {usePlacesStore} from '../../stores/places-store';
import {useRouteLibrary} from '../../stores/route-library-store';
export function TripHeader(){
  const p=usePlacesStore(),library=useRouteLibrary(),[name,setName]=useState(p.tripName);useEffect(()=>setName(p.tripName),[p.tripName]);
  const favorite=library.favorites.some(f=>f.tripId===p.tripId);
  return <section className="trip-header" aria-label="旅行计划">
    <TripManager/>
    <div><input aria-label="旅行名称" maxLength={80} readOnly={p.readOnly} value={name} onChange={e=>setName(e.target.value)} onBlur={()=>{p.renameTrip(name);setName(usePlacesStore.getState().tripName);}} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}}/><button className={favorite?'is-favorite':''} aria-label={favorite?'取消路线收藏':'收藏整条路线'} aria-pressed={favorite} onClick={library.toggleFavorite}><Star size={21} fill={favorite?'currentColor':'none'}/></button></div>
    {p.readOnly?<><p>收藏快照 · 只读查看</p><button onClick={library.editCopy}>复制并编辑</button></>:library.editingId?<><p>正在编辑副本，收藏原件尚未修改。</p><button onClick={()=>library.saveEdit(true)}>更新原收藏</button><button onClick={()=>library.saveEdit(false)}>另存为新收藏</button></>:favorite&&<p>已收藏快照；后续编辑不会自动覆盖收藏。</p>}
    {library.backup&&<button onClick={library.returnToDraft}>返回原行程</button>}
    {library.message&&<p className="library-feedback" aria-live="polite">{library.message}</p>}{library.error&&<p className="route-error" role="alert">{library.error}</p>}
  </section>;
}
