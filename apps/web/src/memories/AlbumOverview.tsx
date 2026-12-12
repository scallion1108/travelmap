import {lazy,Suspense,useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {LocateFixed,Map as MapIcon,MapPinOff,X} from 'lucide-react';
import {chooseAlbum,useMemories} from './store';
import {fitPhotos,usePhotoMap} from './MemoryMap';
import {MemoryPins} from './MemoryPins';
import {memoryView} from './memory-view';
import './album-overview.css';

const Gallery=lazy(()=>import('./JourneyViewer').then(m=>({default:m.Gallery})));

export function AlbumOverview({onClose}:{onClose:()=>void}){
  const dialog=useRef<HTMLDialogElement>(null);
  const data=useMemories(s=>s.data);
  const [albumId,setAlbumId]=useState<string|null>(null);
  const [preview,setPreview]=useState<string|null>(null);
  // Use the library itself for the global view: photos may belong to zero or many albums.
  const view=useMemo(()=>memoryView(data,albumId,true,'all','',!!albumId),[data,albumId]);
  const pending=view.timeline.length-view.points.length;
  const {host,map,error}=usePhotoMap();
  const firstFit=useRef(true);

  useLayoutEffect(()=>{
    const el=dialog.current!;
    el.showModal();
    return ()=>el.close();
  },[]);
  useEffect(()=>{
    if(!map||!view.points.length)return;
    fitPhotos(map,view.points,firstFit.current?0:500);
    firstFit.current=false;
  },[map,view]);

  function showPending(){
    chooseAlbum(albumId);
    useMemories.setState({view:'wall',filter:'unlocated'});
    onClose();
  }

  return <dialog ref={dialog} className="album-overview" aria-label="地图总览" onCancel={e=>{
    if(e.target!==e.currentTarget)return;
    e.preventDefault();
    onClose();
  }}>
    <header className="overview-bar">
      <h2><MapIcon size={21}/>地图总览</h2>
      <select aria-label="总览相册" value={albumId??''} onChange={e=>setAlbumId(e.target.value||null)}>
        <option value="">全部照片</option>
        {data.albums.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}
      </select>
      <span aria-live="polite">已定位 <b>{view.points.length}</b> 张</span>
      {pending>0&&<button className="overview-pending" onClick={showPending} title="查看待定位照片">
        <MapPinOff size={15}/>待定位 {pending} 张
      </button>}
      <button className="overview-fit" onClick={()=>map&&fitPhotos(map,view.points)} disabled={!map||!view.points.length}>
        <LocateFixed size={16}/>查看全貌
      </button>
      <button className="overview-close" aria-label="关闭地图总览" title="关闭地图总览" onClick={onClose}><X size={21}/></button>
    </header>
    <div className="memory-stage">
      <div ref={host} className="memory-map-canvas"/>
      {map&&<MemoryPins map={map} view={view} selectedId={null} select={setPreview} locating={false}/>}
      {error&&<p className="memory-map-note">{error}</p>}
      {!view.points.length&&<div className="overview-empty">
        <MapPinOff size={25}/>
        <strong>{pending?'照片还没有位置信息':albumId?'相册里还没有照片':'导入照片，点亮地图'}</strong>
        {pending>0?<button className="memory-primary" onClick={showPending}>去定位</button>:
          albumId?<button onClick={()=>setAlbumId(null)}>查看全部照片</button>:<button onClick={onClose}>返回照片库</button>}
      </div>}
    </div>
    {preview&&<Suspense fallback={<div role="status" className="overview-empty">正在打开照片…</div>}>
      <Gallery photos={view.points} start={preview} name={view.album?.name??'全部照片'} onClose={()=>setPreview(null)}/>
    </Suspense>}
  </dialog>;
}
