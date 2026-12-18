import {PlanStops} from './PlanStops';
import {lazy,Suspense,useMemo,useEffect,useRef,useState} from 'react';
import {FullscreenControl} from '../components/Map/FullscreenControl';
import {DateField} from '../components/DateField';
import {PanelHeading,HeaderTools} from '../components/SectionNav';
import {Pencil,Info,SlidersHorizontal,MapPin,ChevronRight,Plus,Upload,Map as MapIcon,Images,BookImage,LocateFixed,Download,Play,Footprints,Trash2} from 'lucide-react';
import {useMemories,chooseAlbum} from './store';
import {albumPhotos,type Album} from './model';
import {PhotoImage} from './PhotoImage';
import {MemoryMap} from './MemoryMap';
import {AlbumOverview} from './AlbumOverview';
import {AlbumEditor} from './AlbumEditor';
import {PhotoDetail} from './PhotoDetail';
import {exportMemories,restoreMemories} from './backup';
import {AlbumCover} from './AlbumCover';
import './memories.css';
import './journey.css';
import './workspace.css';
const JourneyViewer=lazy(()=>import('./JourneyViewer').then(m=>({default:m.JourneyViewer})));
const FootprintDialog=lazy(()=>import('./FootprintDialog').then(m=>({default:m.FootprintDialog})));

export function MemoriesPage({active}:{active:boolean}){
 const s=useMemories();const [editing,setEditing]=useState<Album|'new'|null>(null),[lightbox,setLightbox]=useState<string|null>(null),[target,setTarget]=useState(''),[drag,setDrag]=useState(false),[backup,setBackup]=useState(false);
 const inlineOverview=s.view==='overview';
 const mapVisible=s.view==='map'||inlineOverview;
 const [overview,setOverview]=useState(false);
 const [replay,setReplay]=useState(false),[stats,setStats]=useState(false);
 const input=useRef<HTMLInputElement>(null),restoreInput=useRef<HTMLInputElement>(null);
 useEffect(()=>{void useMemories.getState().initialize();},[]);
 useEffect(()=>{if(target&&!s.data.albums.some(a=>a.id===target))setTarget('');},[s.data.albums,target]);
 const album=s.data.albums.find(a=>a.id===s.albumId);const entries=album?albumPhotos(s.data,album.id):[];
 const photos=(album?entries.map(x=>x.photo):[...s.data.photos].sort((a,b)=>(b.capturedAt||'').localeCompare(a.capturedAt||''))).filter(p=>(s.filter==='all'||(s.filter==='located'?!!p.coordinate:!p.coordinate))&&(!s.date||p.capturedAt.startsWith(s.date)));
 const markedDates=useMemo(()=>{
   const items=s.albumId?albumPhotos(s.data,s.albumId).map(x=>x.photo):s.data.photos;
   return new Set(items.filter(p=>s.filter==='all'||(s.filter==='located')===!!p.coordinate).map(p=>p.capturedAt.slice(0,10)).filter(Boolean));
 },[s.albumId,s.data,s.filter]);
 const visible=photos.slice(s.page*48,(s.page+1)*48),selected=s.data.photos.find(p=>p.id===s.selectedId),unlocated=s.data.photos.filter(p=>!p.coordinate).length;
 useEffect(()=>{const last=Math.max(0,Math.ceil(photos.length/48)-1);if(s.page>last)useMemories.setState({page:last});},[photos.length,s.page]);
 const toggle=(id:string)=>useMemories.setState({selectedIds:s.selectedIds.includes(id)?s.selectedIds.filter(x=>x!==id):[...s.selectedIds,id]});
 async function addToAlbum(){const ids=[...s.selectedIds];if(!target)return;if(await s.edit(d=>{let order=d.memberships.filter(m=>m.albumId===target).reduce((n,m)=>Math.max(n,m.order+1),0);for(const id of ids)if(!d.memberships.some(m=>m.albumId===target&&m.photoId===id))d.memberships.push({albumId:target,photoId:id,order:order++,breakBefore:false});}))useMemories.setState({selectedIds:[]});}
 async function removePhotos(permanent:boolean){const ids=[...s.selectedIds];if(!ids.length)return;if(permanent&&!window.confirm(`永久删除 ${ids.length} 张照片及其所有相册引用？本机原图也会删除，无法撤销。`))return;if(await s.edit(d=>{d.memberships=d.memberships.filter(m=>!(ids.includes(m.photoId)&&(permanent||m.albumId===s.albumId)));if(permanent)d.photos=d.photos.filter(p=>!ids.includes(p.id));for(const a of d.albums)if(a.coverPhotoId&&!d.memberships.some(m=>m.albumId===a.id&&m.photoId===a.coverPhotoId))a.coverPhotoId=null;}))useMemories.setState({selectedIds:[],selectedId:ids.includes(s.selectedId??'')?null:s.selectedId});}
 async function move(id:string,delta:number){if(!album)return;const order=entries.map(x=>x.photo.id),i=order.indexOf(id),j=i+delta;if(j<0||j>=order.length)return;[order[i],order[j]]=[order[j],order[i]];await s.edit(d=>{d.albums.find(a=>a.id===album.id)!.sort='manual';for(const m of d.memberships.filter(m=>m.albumId===album.id))m.order=order.indexOf(m.photoId);});}
 async function exportBackup(){if(s.busy)return;useMemories.setState({busy:true,error:'',progress:'正在打包照片原文件…'});try{const blob=await exportMemories(s.data),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`TravelMap-旅行记忆-${new Date().toISOString().slice(0,10)}.zip`;a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);useMemories.setState({message:'备份已生成，包含照片原文件、位置和相册。请妥善保存。'});}catch(e){useMemories.setState({error:String(e)});}finally{useMemories.setState({busy:false,progress:''});}}
 async function restoreBackup(file:File){if(s.busy||!window.confirm('将备份合并到本机：重复照片复用，导入相册另建副本，现有照片信息不会被覆盖。是否继续？'))return;useMemories.setState({busy:true,error:'',progress:'正在校验并恢复备份…'});try{const data=await restoreMemories(file,useMemories.getState().data);useMemories.setState({data,message:'备份已恢复',fitRevision:s.fitRevision+1});}catch(e){useMemories.setState({error:`恢复失败，原有数据未改变：${String(e)}`});}finally{useMemories.setState({busy:false,progress:''});}}
 const activeFilters=Number(!!s.date)+Number(s.filter!=='all')+Number(mapVisible&&!!album&&s.onlyAlbum);
 const filters=<>
   <label>位置<select aria-label="位置筛选" value={s.filter} onChange={e=>useMemories.setState({filter:e.target.value as typeof s.filter,page:0,selectedId:null})}><option value="all">全部照片</option><option value="located">已定位</option><option value="unlocated">待定位</option></select></label>
   <DateField label="照片日期" caption="日期" placeholder="全部日期" value={s.date} marked={markedDates} onChange={date=>useMemories.setState({date,page:0,selectedId:null})}/>
   {activeFilters>0&&<button onClick={()=>useMemories.setState({date:'',filter:'all',page:0,selectedId:null,onlyAlbum:mapVisible&&album?false:s.onlyAlbum})}>清除筛选</button>}
 </>;
 const feedback=<div className={`memory-feedback ${s.error?'error':''}`} role={s.error?'alert':'status'}>{s.progress||s.message}{s.error&&<details open><summary>查看问题</summary><pre>{s.error}</pre></details>}<button aria-label="关闭提示" disabled={s.busy} onClick={()=>useMemories.setState({error:'',message:''})}>×</button></div>;
 const toolbar=<div className={mapVisible?"memory-toolbar floating-toolbar":"memory-toolbar"}>
 <div className={mapVisible?"journey-heading search-box":"journey-heading"}>
   <div className="journey-title">
     <div className="journey-name">
       <h2 title={album?.name}>{inlineOverview?'地图总览':album?.name??'全部旅行记忆'}</h2>
       {mapVisible&&album?.startDate&&<time title={[album.startDate,album.endDate].filter(Boolean).join(' — ')}>{album.startDate}{album.endDate&&' — '+album.endDate}</time>}
     </div>
     {album?.description&&<>
       <button className="album-about" aria-label="相册简介" popoverTarget="album-description"><Info size={15}/></button>
       <p className="memory-description" id="album-description" popover="auto">{album.description}</p>
     </>}
   </div>
   <div className="journey-meta">
     <span>{photos.length} 张照片</span>
     {!!photos.length&&!s.locating.length&&<button onClick={()=>setStats(true)} disabled={s.busy}><Footprints size={14}/>旅行足迹</button>}
     {!mapVisible&&album?.startDate&&<time className="album-period">{album.startDate}{album.endDate&&' — '+album.endDate}</time>}
   </div>
 </div>
 <div className="memory-actions">
   {mapVisible&&<>
     <button className="map-fit" aria-label="适配照片范围" title="查看全貌" onClick={()=>useMemories.setState({fitRevision:s.fitRevision+1})}>
       <LocateFixed size={17}/><span>查看全貌</span>
     </button>
     <button className="map-filter-toggle" popoverTarget="map-filters" aria-label="筛选照片" title="筛选照片" data-active={activeFilters>0}>
       <SlidersHorizontal size={16}/><span>筛选</span>{activeFilters>0&&<b>{activeFilters}</b>}
     </button>
     <div id="map-filters" popover="auto" className="memory-filters" role="group" aria-label="地图筛选">
       {filters}
       {album&&<label className="memory-check"><input type="checkbox" checked={s.onlyAlbum} onChange={e=>useMemories.setState({onlyAlbum:e.target.checked,selectedId:e.target.checked&&!entries.some(x=>x.photo.id===s.selectedId)?null:s.selectedId})}/>仅显示此相册</label>}
       <button className="memory-primary" popoverTarget="map-filters" popoverTargetAction="hide">完成</button>
     </div>
   </>}
   {photos.length>1&&!s.locating.length&&s.view!=='albums'&&<button className="memory-primary" aria-label="旅行回放" title="旅行回放" disabled={s.busy} onClick={()=>setReplay(true)}><Play size={14} fill="currentColor"/><span>旅行回放</span></button>}
   {album&&<><button aria-label="编辑相册" title="编辑相册" disabled={s.busy} onClick={()=>setEditing(album)}><Pencil size={15}/></button><button aria-label="删除相册" title="删除相册" disabled={s.busy} onClick={async()=>{if(window.confirm(`删除相册「${album.name}」？照片仍保留在照片库。`)&&await s.edit(d=>{d.albums=d.albums.filter(a=>a.id!==album.id);d.memberships=d.memberships.filter(m=>m.albumId!==album.id);})){chooseAlbum(null);}}}><Trash2 size={15}/></button></>}</div></div>;
 return <div className="memories-app" onDragOver={e=>{if(e.dataTransfer.types.includes('Files')&&!lightbox&&!replay&&!stats&&!overview){e.preventDefault();setDrag(true);}}} onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node))setDrag(false);}} onDrop={e=>{e.preventDefault();setDrag(false);if(!s.busy&&!lightbox&&!replay&&!stats&&!overview)void s.importFiles(Array.from(e.dataTransfer.files));}}>
 {active&&<HeaderTools>
   <div className="header-right">
     <div className="memory-view-tabs">{([['map','地图',MapIcon],['wall','照片墙',Images],['albums','相册',BookImage]] as const).map(([value,label,Icon])=><button key={value} aria-label={label} title={label} aria-pressed={value==='map'?mapVisible:s.view===value} onClick={()=>useMemories.setState({view:value})}><Icon size={16}/><span>{label}</span></button>)}</div>
     <span className="phase-label">仅保存在此浏览器</span>
     <button aria-label="记忆备份" title="记忆备份" className="icon-button" onClick={()=>setBackup(!backup)}><Download size={16}/><span className="memory-backup-label">备份</span></button>
     <button aria-label="使用帮助" className="icon-button" popoverTarget="memory-help"><Info size={19}/></button>
   </div>
 </HeaderTools>}
 <section id="memory-help" popover="auto" aria-label="旅行记忆使用帮助">
   <strong>旅行记忆</strong>
   <p>导入照片后，有位置的照片会自动上图。没有位置的照片可在「待定位照片」里手动标点。</p>
   <p>在「草稿」加入旅行计划，再从「计划」导入记忆。点地图站点或站名旁的相机，可直接上传到该位置。</p>
   <p>选择相册查看足迹，再点一次回到总览。打开「旅行回放」，按拍摄顺序重温旅程。</p>
   <p>照片只保存在本浏览器中，清理数据前请备份。</p>
 </section>
 <input ref={input} data-testid="memory-files" type="file" accept="image/jpeg,image/png,image/webp,.heic,.heif" multiple hidden onChange={e=>{void s.importFiles(Array.from(e.target.files??[]));e.target.value='';}}/>
 <input ref={restoreInput} data-testid="memory-restore" type="file" accept=".zip" hidden onChange={e=>{if(e.target.files?.[0])void restoreBackup(e.target.files[0]);e.target.value='';}}/>
 <div className="memory-workspace"><aside className="memory-sidebar"><PanelHeading title="旅行记忆"/><div className="memory-intro"><button className="memory-primary" disabled={s.busy||!s.loaded} onClick={()=>input.current?.click()}><Upload size={17}/>导入照片</button>{!s.error&&(s.progress||s.message)?feedback:<small>可拖入 JPEG、PNG、WebP</small>}
   {unlocated>0 && <button className="memory-unlocated" aria-pressed={s.view==='wall'&&!album&&s.filter==='unlocated'}
     onClick={()=>{chooseAlbum(null);useMemories.setState({view:'wall',filter:'unlocated'});}}>
     <MapPin size={16} aria-hidden="true"/>待定位照片 <b>{unlocated}</b><ChevronRight size={16} aria-hidden="true"/>
   </button>}
 </div>
 {album?.route&&<PlanStops key={album.id} route={album.route}/>}
 <button className={`memory-album-row ${!inlineOverview&&!album&&s.filter!=='unlocated'?'active':''}`} onClick={()=>chooseAlbum(null)}><Images size={20}/><span><strong>全部旅行记忆</strong><small>{s.data.photos.length} 张照片 · {s.data.albums.length} 本相册</small></span></button>
 <div className="memory-heading"><h2>我的相册</h2><button disabled={s.busy||!s.loaded} aria-label="新建相册" onClick={()=>setEditing('new')}><Plus size={16}/>新建相册</button></div>
 <button className="album-overview-entry" aria-current={inlineOverview?"page":undefined} aria-label="地图总览" aria-haspopup="dialog" disabled={!s.loaded||s.busy||!!s.locating.length} onClick={()=>setOverview(true)}>
   <MapIcon size={18}/>地图总览<small>{s.data.photos.length-unlocated} 张已定位</small><ChevronRight size={16}/>
 </button>
 <div className="memory-album-list">{s.data.albums.map(a=>{const count=s.data.memberships.filter(m=>m.albumId===a.id).length;return <button key={a.id} aria-pressed={a.id===s.albumId} className={`memory-album-row ${a.id===s.albumId?'active':''}`} title={a.id===s.albumId?"再次点击返回地图总览":undefined} onClick={()=>chooseAlbum(a.id,true)}><span className="memory-album-thumb"><AlbumCover album={a} data={s.data} small/></span><span><strong><i style={{background:a.color}}/>{a.name}</strong><small>{count} 张 · {a.startDate||'日期未设置'}</small></span></button>;})}{!s.data.albums.length&&<p className="memory-muted">还没有相册</p>}</div>
</aside>
 <main className="memory-main">{!mapVisible&&toolbar}
 {!mapVisible&&<div className="memory-filters">{filters}</div>}
 {s.error&&feedback}
 {s.locating.length>0&&<section className="memory-position-panel" aria-label="手动定位"><strong>正在为 {s.locating.length} 张照片定位</strong><span>点击地图选择位置，也可拖动蓝色标记调整。</span>{s.temporary&&<small>{s.temporary.longitude.toFixed(6)}, {s.temporary.latitude.toFixed(6)} · WGS84</small>}<button className="memory-primary" disabled={!s.temporary||s.busy} onClick={async()=>{const pos=s.temporary,ids=[...s.locating];if(pos&&await s.edit(d=>{for(const p of d.photos.filter(p=>ids.includes(p.id)))Object.assign(p,{coordinate:pos,locationSource:'manual',updatedAt:new Date().toISOString()});}))useMemories.setState({locating:[],temporary:null,selectedIds:[],filter:s.filter==='unlocated'?'all':s.filter,fitRevision:s.fitRevision+1});}}>确认位置</button><button disabled={s.busy} onClick={()=>useMemories.setState({locating:[],temporary:null})}>取消定位</button></section>}
 {s.selectedIds.length>0&&<div className="memory-bulk"><strong>已选 {s.selectedIds.length} 张</strong><select aria-label="加入目标相册" value={target} onChange={e=>setTarget(e.target.value)}><option value="">选择相册</option>{s.data.albums.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select><button disabled={!target||s.busy} onClick={()=>void addToAlbum()}>加入相册</button><button disabled={s.busy} onClick={()=>useMemories.setState({locating:[...s.selectedIds],temporary:null,view:'map',selectedId:null})}>批量定位</button>{album&&<button disabled={s.busy} onClick={()=>void removePhotos(false)}>移出此相册</button>}<button disabled={s.busy} onClick={()=>void removePhotos(true)}>删除照片</button><button onClick={()=>useMemories.setState({selectedIds:[]})}>取消选择</button></div>}
 <div className="memory-content"><div className="memory-display">
 {mapVisible&&<>{toolbar}<FullscreenControl/></>}
 {mapVisible?<MemoryMap active={active}/>:
 s.view==='albums'?<div className="memory-album-grid">{s.data.albums.map(a=>{const count=s.data.memberships.filter(m=>m.albumId===a.id).length;return <button className="memory-album-card" key={a.id} onClick={()=>{chooseAlbum(a.id);useMemories.setState({view:'map'});}}><AlbumCover album={a} data={s.data}/><strong>{a.name}</strong><small>{count} 张照片 · {a.startDate||'日期未设置'}</small>{a.description&&<p>{a.description}</p>}</button>})}<button className="memory-new-album" disabled={s.busy} onClick={()=>setEditing('new')}><Plus size={28}/>新建旅行相册</button></div>:
 <div className="memory-wall"><div className="memory-wall-heading"><span>{album?.sort==='manual'?'按手动顺序':'按拍摄时间'}{album&&' · 箭头排序'}</span><button onClick={()=>useMemories.setState({selectedIds:Array.from(new Set([...s.selectedIds,...visible.map(p=>p.id)]))})}>选择本页</button></div><div className="memory-photo-grid">{visible.map((p,i)=><article className={`memory-photo-card ${s.selectedId===p.id?'active':''}`} key={p.id}><button className="memory-photo-open" aria-label={p.title+(p.coordinate?' 已定位':' 待定位')} onClick={()=>useMemories.setState({selectedId:p.id})} onDoubleClick={()=>setLightbox(p.id)}><PhotoImage id={p.id} alt={p.title}/>{!p.coordinate&&<span className="pending-location">待定位</span>}</button><label className="memory-photo-select"><input aria-label={`选择 ${p.title}`} type="checkbox" checked={s.selectedIds.includes(p.id)} onChange={()=>toggle(p.id)}/></label><strong>{p.title}</strong><small>{p.capturedAt.slice(0,10)||'日期未知'}</small>{album&&<div className="memory-order"><button aria-label={`上移 ${p.title}`} disabled={s.busy||entries[0]?.photo.id===p.id} onClick={()=>void move(p.id,-1)}>↑</button><span>{s.page*48+i+1}</span><button aria-label={`下移 ${p.title}`} disabled={s.busy||entries.at(-1)?.photo.id===p.id} onClick={()=>void move(p.id,1)}>↓</button><label><input type="checkbox" checked={entries.find(x=>x.photo.id===p.id)?.membership.breakBefore??false} disabled={s.busy} onChange={e=>void s.edit(d=>{d.memberships.find(m=>m.albumId===album.id&&m.photoId===p.id)!.breakBefore=e.target.checked;})}/>在此前断开</label></div>}</article>)}</div>{!photos.length&&<div className="memory-empty"><Images size={40}/><h3>这里还没有照片</h3><p>{s.filter!=='all'||s.date?'试试清除筛选条件。':album?'导入照片，或从全部照片中选择加入此相册。':'导入第一组旅行照片，开始整理你的记忆。'}</p></div>}{photos.length>48&&<div className="memory-pagination"><button disabled={s.page===0} onClick={()=>useMemories.setState({page:s.page-1})}>上一页</button><span>{s.page+1} / {Math.max(1,Math.ceil(photos.length/48))}</span><button disabled={(s.page+1)*48>=photos.length} onClick={()=>useMemories.setState({page:s.page+1})}>下一页</button></div>}</div>}
 </div>{selected&&!s.locating.length&&<PhotoDetail key={selected.id} photo={selected} onClose={()=>useMemories.setState({selectedId:null})} onOpen={()=>setLightbox(selected.id)}/>}</div>
 </main></div>
 {active&&overview&&<AlbumOverview onClose={()=>setOverview(false)}/>}
 {editing&&<AlbumEditor album={editing==='new'?undefined:editing} onClose={()=>setEditing(null)}/>}
 <Suspense fallback={<div className="memory-shade" role="status"><span className="journey-loading">正在打开…</span></div>}>
   {active&&(lightbox||replay)&&<JourneyViewer start={lightbox} onClose={()=>{setLightbox(null);setReplay(false);}}/>}
   {active&&stats&&<FootprintDialog name={album?.name??'全部旅行记忆'} photos={photos} onClose={()=>setStats(false)}/>}
 </Suspense>
 {backup&&<div className="memory-shade"><section className="memory-dialog" role="dialog" aria-modal="true" aria-label="记忆备份"><div className="memory-heading"><h2>记忆备份</h2><button aria-label="关闭备份" onClick={()=>setBackup(false)}>×</button></div><p>ZIP 包含原图、位置、文字和相册，可在其他设备恢复。</p><p>清理浏览器数据会删除本机照片。备份含 GPS，请妥善保管。</p><div className="memory-actions"><button disabled={s.busy||!s.loaded} className="memory-primary" onClick={()=>void exportBackup()}>下载完整备份</button><button disabled={s.busy||!s.loaded} onClick={()=>restoreInput.current?.click()}>从 ZIP 恢复</button></div><small>单张照片上限 40 MB；单份备份上限 300 MB。恢复会合并，不覆盖现有照片信息。</small>{s.progress&&<p role="status">{s.progress}</p>}{s.error&&<p role="alert">{s.error}</p>}</section></div>}
 {drag&&<div className="memory-drop"><Upload size={38}/><h2>松开鼠标，导入旅行照片</h2><p>{album?'将加入「'+album.name+'」':'将保存到全部旅行记忆'}</p></div>}
 </div>;
}

