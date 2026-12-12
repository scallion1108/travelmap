import {useEffect,useState} from 'react';
import {MapPin, LocateFixed} from 'lucide-react';
import {PhotoImage} from './PhotoImage';
import {useMemories} from './store';
import {validTime,validOffset,type Photo} from './model';

export function PhotoDetail({photo,onClose,onOpen}:{photo:Photo;onClose:()=>void;onOpen:()=>void}){
 const s=useMemories();const [title,setTitle]=useState(photo.title),[notes,setNotes]=useState(photo.notes),[time,setTime]=useState(photo.capturedAt),[offset,setOffset]=useState(photo.timezoneOffset);
 useEffect(()=>{setTitle(photo.title);setNotes(photo.notes);setTime(photo.capturedAt);setOffset(photo.timezoneOffset);},[photo.id,photo.updatedAt]);
 const updateLocation=async(mode:'restore'|'clear')=>s.edit(d=>{const p=d.photos.find(x=>x.id===photo.id)!;p.coordinate=mode==='restore'?p.originalCoordinate:null;p.locationSource=p.coordinate?'exif':'none';p.updatedAt=new Date().toISOString();});
 return <aside className="memory-detail" aria-label="照片详情"><div className="memory-heading"><h2>照片详情</h2><button aria-label="关闭照片详情" onClick={onClose}>×</button></div><button className="memory-detail-preview" onClick={onOpen} aria-label="查看大图"><PhotoImage id={photo.id} alt={photo.title}/></button>
 <section className="memory-location" aria-label="照片位置">
   <div className="memory-location-heading">
     <MapPin size={16} aria-hidden="true"/>
     <strong>{photo.coordinate?'已定位':'待定位'}</strong>
     {photo.coordinate&&<small>{photo.locationSource==='exif'?'来自照片 GPS':'手动位置'}</small>}
   </div>
   <p>{photo.coordinate
     ? `${photo.coordinate.longitude.toFixed(6)}, ${photo.coordinate.latitude.toFixed(6)} · WGS84`
     : '请在地图上标记拍摄地点。'}</p>
   <button className="memory-primary memory-locate" disabled={s.busy}
     onClick={()=>useMemories.setState({view:'map',locating:[photo.id],temporary:photo.coordinate,selectedId:null})}>
     <LocateFixed size={17} aria-hidden="true"/>在地图上{photo.coordinate?'调整':'定位'}
   </button>
   {(photo.originalCoordinate||photo.coordinate)&&<div className="memory-actions">
     {photo.originalCoordinate&&<button disabled={s.busy} onClick={()=>void updateLocation('restore')}>恢复原始 GPS</button>}
     {photo.coordinate&&<button disabled={s.busy} onClick={()=>void updateLocation('clear')}>清除位置</button>}
   </div>}
 </section>
 <form onSubmit={async e=>{e.preventDefault();if(!validTime(time)||!validOffset(offset)){useMemories.setState({error:'请填写有效的日期与时区偏移（-14:00 至 +14:00），未知可留空。'});return;}await s.edit(d=>{const p=d.photos.find(x=>x.id===photo.id)!;Object.assign(p,{title:title.trim()||p.originalFileName,notes,capturedAt:time,timezoneOffset:offset,capturedTimeSource:time!==photo.capturedAt||offset!==photo.timezoneOffset?'manual':photo.capturedTimeSource,updatedAt:new Date().toISOString()});});}}><fieldset disabled={s.busy}>
 <label>照片名称<input maxLength={2000} value={title} onChange={e=>setTitle(e.target.value)}/></label><label>拍摄时间<input type="datetime-local" step="1" value={time} onChange={e=>setTime(e.target.value)}/></label><label>时区偏移<input placeholder="未知可留空，例如 +08:00" pattern="[+-](0[0-9]|1[0-4]):[0-5][0-9]" value={offset} onChange={e=>setOffset(e.target.value)}/></label>
 <small>{photo.capturedTimeSource==='file'?'时间来自文件修改时间（UTC），可能不是拍摄时间。':photo.capturedTimeSource==='unknown'?'未读取到拍摄时间。':photo.capturedTimeSource==='manual'?'时间已手动编辑。':'时间来自照片 EXIF。'}{!offset&&' 时区未知，按照片所示时间排序。'}</small>
 <label>照片故事<textarea maxLength={20000} value={notes} onChange={e=>setNotes(e.target.value)} placeholder="那一刻，发生了什么？"/></label><button className="memory-primary" type="submit">保存照片信息</button></fieldset></form>
 <small>原文件：{photo.originalFileName} · {photo.width} × {photo.height}</small>
 </aside>;
}

export function Lightbox({ids,start,onClose}:{ids:string[];start:string;onClose:()=>void}){
 const s=useMemories();const [index,setIndex]=useState(Math.max(0,ids.indexOf(start)));const p=s.data.photos.find(p=>p.id===ids[index]);
 useEffect(()=>{const key=(e:KeyboardEvent)=>{if(e.key==='Escape')onClose();if(e.key==='ArrowRight')setIndex(i=>(i+1)%ids.length);if(e.key==='ArrowLeft')setIndex(i=>(i+ids.length-1)%ids.length);};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);},[ids.length,onClose]);
 return <div className="memory-lightbox" role="dialog" aria-modal="true" aria-label="照片大图"><button autoFocus className="memory-lightbox-close" onClick={onClose} aria-label="关闭大图">×</button><button onClick={()=>setIndex((index+ids.length-1)%ids.length)} aria-label="上一张">‹</button>{p&&<figure><PhotoImage id={p.id} original alt={p.title}/><figcaption>{p.title}<small>{index+1} / {ids.length} · {p.capturedAt.replace('T',' ')||'拍摄时间未知'}</small></figcaption></figure>}<button onClick={()=>setIndex((index+1)%ids.length)} aria-label="下一张">›</button></div>;
}
