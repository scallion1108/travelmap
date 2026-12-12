import {useEffect,useMemo,useRef} from 'react';
import {X} from 'lucide-react';
import type {Photo} from './model';
import {footprintSummary} from './footprints';

export function FootprintDialog({name,photos,onClose}:{name:string;photos:Photo[];onClose:()=>void}){
  const ref=useRef<HTMLDialogElement>(null);
  const summary=useMemo(()=>footprintSummary(photos),[photos]);
  useEffect(()=>{
    const dialog=ref.current!;
    dialog.showModal();
    return ()=>dialog.close();
  },[]);
  return <dialog className="footprint-dialog" ref={ref} aria-label="旅行足迹"
    onCancel={e=>{e.preventDefault();onClose();}}
    onClick={e=>{if(e.target===ref.current)onClose();}}>
    <div className="footprint-head">
      <div><h2>旅行足迹</h2><small>{name} · 已定位 {summary.located} 张</small></div>
      <button onClick={onClose} aria-label="关闭旅行足迹"><X size={19}/></button>
    </div>
    <div className="footprint-body">
      <div className="footprint-totals">
        <span><b>{photos.length}</b>照片</span>
        <span><b>{summary.days}</b>旅行天数</span>
        <span><b>{summary.cities}</b>城市</span>
        <span><b>{summary.regions}</b>省区</span>
      </div>
      <div className="footprint-list">
        {summary.list.map(([id,row],i)=><details key={id} open={!i}>
          <summary>{row.name}<small>{row.count} 张照片</small></summary>
          {row.cities.size?<ul>{[...row.cities].map(city=><li key={city}>{city}</li>)}</ul>:<p>附近未匹配到城市。</p>}
        </details>)}
        {!summary.located?<p>为照片标记位置后，就能在这里查看足迹。</p>:
          summary.matched<summary.located&&<p>{summary.located-summary.matched} 张已定位照片未匹配到地区。</p>}
      </div>
      <p>按当前筛选中有照片的日期计天。省区和城市由本机估算，附近 25 公里内的城镇可能与实际行政区不同。</p>
      <a href="https://www.geonames.org/export/" target="_blank" rel="noreferrer">GeoNames</a>
      {' · '}<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>
    </div>
  </dialog>;
}
