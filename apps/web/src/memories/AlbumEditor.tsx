import {DateField} from '../components/DateField';
import {useState} from 'react';
import {useTripsStore} from '../stores/trips-store';
import {albumPhotos,colors,type Album} from './model';
import {chooseAlbum,useMemories} from './store';

export function AlbumEditor({album,onClose}:{album?:Album;onClose:()=>void}){
 const s=useMemories(),plans=useTripsStore(x=>x.plans).filter(plan=>plan.sourceFavoriteId);
 const [value,setValue]=useState<Album>(album??{id:crypto.randomUUID(),name:'',description:'',coverPhotoId:null,startDate:'',endDate:'',linkedTripId:'',color:colors[s.data.albums.length%colors.length],sameDayLines:true,crossDayLines:false,sort:'time',createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()});
 const change=(patch:Partial<Album>)=>setValue({...value,...patch});
 return <div className="memory-shade"><form className="memory-dialog" role="dialog" aria-modal="true" aria-label={album?'编辑相册':'新建相册'} onSubmit={async e=>{e.preventDefault();if(await s.edit(d=>{const a={...value,name:value.name.trim(),updatedAt:new Date().toISOString()};const i=d.albums.findIndex(x=>x.id===a.id);if(i<0)d.albums.push(a);else d.albums[i]=a;})){chooseAlbum(value.id);onClose();}}}>
 <div className="memory-heading"><h2>{album?'编辑相册':'新建旅行相册'}</h2><button type="button" aria-label="关闭相册编辑" onClick={onClose}>×</button></div>
 <fieldset disabled={s.busy}><label>相册名称<input autoFocus required maxLength={200} value={value.name} onChange={e=>change({name:e.target.value})}/></label>
 <div className="memory-fields"><DateField label="开始日期" value={value.startDate} onChange={startDate=>change({startDate})}/><DateField label="结束日期" min={value.startDate} initialDate={value.startDate} value={value.endDate} onChange={endDate=>change({endDate})}/></div>
 <label>旅行简介<textarea maxLength={20000} value={value.description} onChange={e=>change({description:e.target.value})} placeholder="添加旅行简介"/></label>
 {value.route?<small>已导入路线 · {value.route.days} 天 · {value.route.stops.length} 站</small>:<label>关联旅行计划（可选）<select value={value.linkedTripId} onChange={e=>change({linkedTripId:e.target.value})}><option value="">不关联</option>{value.linkedTripId&&!plans.some(p=>p.trip.tripId===value.linkedTripId)&&<option value={value.linkedTripId}>原计划未在本机保存</option>}{plans.map(p=><option key={p.trip.tripId} value={p.trip.tripId}>{p.trip.tripName}</option>)}</select></label>}
 {album&&<label>相册封面<select value={value.coverPhotoId??''} onChange={e=>change({coverPhotoId:e.target.value||null})}><option value="">自动生成轨迹封面</option>{albumPhotos(s.data,album.id).map(x=><option key={x.photo.id} value={x.photo.id}>{x.photo.title}</option>)}</select></label>}
 <div className="memory-fields"><label>路线颜色<input type="color" value={value.color} onChange={e=>change({color:e.target.value})}/></label><label>照片排序<select value={value.sort} onChange={e=>change({sort:e.target.value as Album['sort']})}><option value="time">按拍摄时间</option><option value="manual">手动排序</option></select></label></div>
 <fieldset className="album-lines">
   <legend>照片连线</legend>
   {(['sameDayLines','crossDayLines'] as const).map(key=>{
     const cross=key==='crossDayLines';
     return <label key={key} className="memory-check">
       <input type="checkbox" checked={value[key]} onChange={e=>change({[key]:e.target.checked})}/>
       {cross?'跨日连线':'同日连线'}
       <svg aria-hidden="true" viewBox="0 0 52 20" width="52" height="20">
         <path d="M2 14 Q12 2 25 10 T50 5" fill="none" stroke={cross?'#bf572c':value.color}
           strokeWidth="3" strokeLinecap="round" strokeDasharray={cross?'6 6':undefined}/>
       </svg>
     </label>;
   })}
   <small>跨日连线连接前一天末张与次日首张。</small>
 </fieldset>
 <button className="memory-primary" disabled={!value.name.trim()} type="submit">保存相册</button></fieldset>
 </form></div>;
}
