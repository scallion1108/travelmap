import {useEffect,useMemo,useState} from 'react';
import {Check,Import} from 'lucide-react';
import {readGuest,previewGuest,importGuest,type GuestSource} from './guest-planner';
import {syncLabels,useCloudSync} from './planner-sync';

export function GuestImport({email,back,close,busy,setBusy}:{
  email:string;back:()=>void;close:()=>void;busy:boolean;setBusy:(value:boolean)=>void;
}){
  const [source,setSource]=useState<GuestSource|null>();
  const [selected,setSelected]=useState('');
  const {preview,problem}=useMemo(()=>{
    if(!source)return {};
    try{return {preview:previewGuest(source,selected)};}
    catch(e){return {problem:e instanceof Error?e.message:'请重新核对行程。'};}
  },[source,selected]);
  const [error,setError]=useState('');
  const [done,setDone]=useState(false);
  const [attempt,setAttempt]=useState(0);
  const sync=useCloudSync(s=>s.phase);
  useEffect(()=>{
    let active=true;
    setError('');setSource(undefined);setSelected('');
    void readGuest().then(result=>{if(active)setSource(result);},e=>{
      if(active)setError(e instanceof Error && !(e instanceof SyntaxError) && !(e instanceof DOMException)
        ?e.message:'暂时无法读取游客数据。请返回游客空间检查行程。');
    });
    return ()=>{active=false;};
  },[attempt]);
  async function confirm(){
    if(!preview||busy)return;
    setBusy(true);
    try{await importGuest(preview);setDone(true);}
    catch(e){setError(e instanceof Error && !(e instanceof DOMException)?e.message:'导入未完成，请检查保存状态并重新预览。');}
    finally{setBusy(false);}
  }
  const blocked=['conflict','incoming','stale','invalid'].includes(sync);
  return <div className="guest-import">
    {done?<><p role="status"><Check size={18}/>已导入此账号，游客原件仍保留。</p>
      <p>规划同步 · {syncLabels[sync]}</p>
      <button type="button" className="account-primary" onClick={close}>完成</button></>:
    <>
      {source?.options.restoreWorkspace&&!error&&<label>导入范围
        <select value={selected} disabled={busy} onChange={e=>setSelected(e.target.value)}>
          <option value="">全部游客规划与收藏</option>
          {source.data.plans.map(s=><option key={s.trip.tripId} value={s.trip.tripId}>
            {s.sourceFavoriteId?'计划':'行程'} · {s.trip.tripName}
          </option>)}
        </select>
      </label>}
      {error?<><p role="alert">{error}</p><button type="button" onClick={()=>setAttempt(n=>n+1)}>重新预览</button></>:
       source===null?<p className="account-note">此浏览器暂无游客行程或收藏。</p>:
       problem?<p role="alert">{problem}</p>:
       !preview?<p role="status">正在读取本机游客数据…</p>:
       !preview.total?<p className="account-note">这些游客数据已在账号中，无需重复导入。</p>:
       <>
         <p>导入到 <strong>{email}</strong></p>
         <section aria-label="将新增的游客数据">
           {(!!preview.additions.journeys.length||!!preview.additions.drafts.length)&&<ul>
             {preview.additions.journeys.map(trip=>
               <li key={trip.tripId}><strong>{trip.tripName}</strong><span>{trip.days.length} 天 · {trip.stops.length} 站</span></li>)}
             {preview.additions.drafts.map(d=><li key={'draft:'+d.id}>
               <strong>草稿 · {d.favoriteName}</strong><span>{d.snapshot.trip.days.length} 天 · {d.snapshot.trip.stops.length} 站</span></li>)}
           </ul>}
           <p>新增 {preview.additions.journeys.length} 份行程与计划 · {preview.additions.drafts.length} 份草稿</p>
           {!selected&&<p>新增 {preview.additions.places} 个地点收藏 · {preview.additions.bookmarks} 条路线收藏</p>}
         </section>
         {!!preview.duplicates&&<p>跳过 {preview.duplicates} 个重复项目，保留账号内的版本。</p>}
         {preview.warnings.map(w=><p key={w}>{w}</p>)}
         <p className="account-note">游客原件保留。行程含坐标、备注和预算，{sync==='paused'?'恢复同步后会上传。':'将随账号同步。'}照片和相册不导入。</p>
         {blocked?<p role="alert">请返回账号处理云同步提示。</p>:
           <button type="button" className="account-primary" disabled={busy||sync==='syncing'} onClick={()=>void confirm()}>
             <Import size={17}/>{busy?'正在导入…':sync==='syncing'?'等待同步…':'一键导入'}
           </button>}
       </>}
      <button type="button" disabled={busy} onClick={back}>返回账号</button>
    </>}
  </div>;
}
