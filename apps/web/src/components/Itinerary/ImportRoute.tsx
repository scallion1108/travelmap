import type {Place} from '@travelmap/shared-types';
import {useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {ArrowRight,Check,ChevronRight,Clipboard,FileUp,ImagePlus,Link2,Plus,QrCode,Star,X} from 'lucide-react';
import {readShareImage,readShareText} from '../../services/route-import';
import {readShareFile} from '../../services/trip-share';
import {clearShareUrl} from '../../services/share-url';
import {sameContent} from '../../services/route-drafts';
import {tripPlaces} from '../../services/trip-catalog';
import {stopsForDay} from '../../services/trip-days';
import {useRouteLibrary,type TripSnapshot} from '../../stores/route-library-store';
import {usePlacesStore} from '../../stores/places-store';
import {RouteThumbnail} from './RouteThumbnail';
import {formatDistance} from './RoutePanel';
import './route-import.css';

type Preview=Awaited<ReturnType<typeof readShareFile>>;
const modes=[['link','分享链接',Link2],['qr','二维码',QrCode],['file','文件',FileUp]] as const;
type Mode=typeof modes[number][0];

export function ImportRouteButton({compact=false}:{compact?:boolean}){
  const [open,setOpen]=useState(false);
  return <>
    <button className={compact?'route-import-small':'route-import-entry'} onClick={()=>setOpen(true)} aria-haspopup="dialog">
      {compact?<><Plus size={16}/>导入路线</>:<><Link2 size={18}/>导入好友分享的路线<ChevronRight size={16}/></>}
    </button>
    {open&&createPortal(<ImportDialog close={()=>setOpen(false)}/>,document.body)}
  </>;
}

function ImportDialog({close}:{close:()=>void}){
  const dialog=useRef<HTMLDialogElement>(null);
  const input=useRef<HTMLInputElement>(null);
  const field=useRef<HTMLTextAreaElement>(null);
  const task=useRef<AbortController|null>(null);
  const [mode,setMode]=useState<Mode>('link');
  const [text,setText]=useState('');
  const [preview,setPreview]=useState<Preview|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [dragging,setDragging]=useState(false);
  useEffect(()=>{
    dialog.current?.showModal();
    field.current?.focus();
    return ()=>task.current?.abort();
  },[]);

  function reset(next:Mode){
    task.current?.abort();
    setMode(next);setPreview(null);setBusy(false);setError('');setText('');setDragging(false);
  }
  async function parse(read:(signal:AbortSignal)=>Promise<Preview>){
    task.current?.abort();
    const controller=new AbortController();
    task.current=controller;
    const {signal}=controller;
    setError('');setPreview(null);setBusy(true);
    try{
      const data=await read(signal);
      if(!signal.aborted)setPreview(data);
    }catch(e){
      if(!signal.aborted)setError(e instanceof Error?e.message:'无法识别这条路线。');
    }finally{if(!signal.aborted)setBusy(false);}
  }
  function fromText(value:string){
    setText(value);
    if(!value.trim()){reset('link');return;}
    void parse(()=>readShareText(value));
  }
  function fromFiles(files:FileList){
    if(files.length!==1){reset(mode);setError('请一次选择一个文件。');return;}
    const file=files[0];
    const image=file.type.startsWith('image/');
    reset(image?'qr':'file');
    void parse(signal=>image?readShareImage(file,signal):readShareFile(file));
  }
  function clipboard(){
    field.current?.focus();
    void parse(async signal=>{
      let value:string;
      try{value=await navigator.clipboard.readText();}
      catch{throw new Error('无法读取剪贴板，请在输入框中手动粘贴。');}
      signal.throwIfAborted();
      setText(value);
      return readShareText(value);
    });
  }
  const qr=mode==='qr';
  return <dialog className="import-dialog" ref={dialog} aria-labelledby="import-title" onCancel={close}
    onPaste={e=>{
      if(e.clipboardData.files.length){e.preventDefault();fromFiles(e.clipboardData.files);}
      else if(e.target!==field.current){
        const value=e.clipboardData.getData('text/plain');
        if(value){e.preventDefault();reset('link');fromText(value);}
      }
    }}
    onDragOver={e=>{e.preventDefault();if(e.dataTransfer.types.includes('Files'))setDragging(true);}}
    onDragLeave={e=>{if(!(e.relatedTarget instanceof Node)||!e.currentTarget.contains(e.relatedTarget))setDragging(false);}}
    onDrop={e=>{e.preventDefault();setDragging(false);if(e.dataTransfer.files.length)fromFiles(e.dataTransfer.files);}}
    data-dragging={dragging}>
    <header><h2 id="import-title"><Link2 size={21}/>导入路线</h2>
      <button aria-label="关闭导入路线" onClick={close}><X size={19}/></button>
    </header>
    {preview?<RoutePreview data={preview} close={close} again={()=>reset(mode)}/>:<>
      <div className="import-modes" role="group" aria-label="导入方式">
        {modes.map(([key,label,Icon])=><button key={key} aria-pressed={mode===key} onClick={()=>reset(key)}>
          <Icon size={16}/>{label}</button>)}
      </div>
      {mode==='link'?<>
        <textarea ref={field} rows={4} spellCheck={false} value={text} aria-label="好友分享链接"
          placeholder="粘贴分享链接，或包含链接的聊天消息" onChange={e=>fromText(e.target.value)}/>
        <button className="import-primary" disabled={busy} onClick={clipboard}><Clipboard size={16}/>从剪贴板粘贴</button>
      </>:<>
        <button className="import-drop" onClick={()=>input.current?.click()}>
          {qr?<ImagePlus size={26}/>:<FileUp size={26}/>}
          <strong>{qr?'选择二维码图片':'选择行程文件'}</strong>
          <span>{qr?'可直接粘贴截图，或拖入 PNG、JPEG、WebP':'也可拖入好友分享的 JSON 文件'}</span>
        </button>
        <input type="file" hidden aria-label={qr?'二维码图片文件':'选择行程文件'} ref={input}
          accept={qr?'image/png,image/jpeg,image/webp':'.json,application/json'}
          onChange={e=>{if(e.target.files?.length)fromFiles(e.target.files);e.target.value='';}}/>
      </>}
      {error?<p role="alert">{error}</p>:<p role="status">{busy?'正在识别路线…':'仅在本机识别，不会覆盖当前行程'}</p>}
    </>}
  </dialog>;
}

function RoutePreview({data:{snapshot,warnings},close,again}:{data:Preview;close:()=>void;again:()=>void}){
  const {trip,statistics}=snapshot;
  const library=useRouteLibrary();
  const [error,setError]=useState('');
  const saved=library.bookmarks.find(b=>b.tripId===trip.tripId);
  const changed=saved&&!sameContent(saved.snapshot,snapshot);
  const draft=library.favorites.find(d=>d.snapshot.sharedOrigin===trip.tripId);
  function save(){
    if(!library.bookmark(snapshot,!!changed)){setError(useRouteLibrary.getState().error);return;}
    setError('');
  }
  function view(){
    if(!library.openShared(snapshot)){setError(useRouteLibrary.getState().error);return;}
    clearShareUrl();
    if(warnings.length)useRouteLibrary.setState({message:warnings.join(' ')});
    close();
  }
  return <>
    <div className="import-result"><Check size={16}/>已识别路线
      <button onClick={again}>换一条</button>
    </div>
    <RouteSummary snapshot={snapshot}/>
    {changed?<p>与收藏版本不同。更新收藏会替换原版，保留你的草稿。</p>:
      saved?<p role="status">已保存到 <button className="import-saved" onClick={()=>{
        usePlacesStore.getState().setTab('favorites','shared-routes');close();
      }}>收藏 › 路线收藏</button></p>:null}
    {draft&&<p>已有草稿「{draft.favoriteName}」，查看完整路线后可继续编辑。</p>}
    {!statistics.complete&&<p>打开后将按地点重新规划缺失的道路。</p>}
    {error&&<p role="alert">{error}</p>}
    <div className="import-buttons">
      <button disabled={!!saved&&!changed} onClick={save}>
        <Star size={16} fill={saved?'currentColor':'none'}/>{changed?'更新收藏':saved?'已收藏':'收藏路线'}
      </button>
      <button className="import-primary" onClick={view}>查看完整路线<ArrowRight size={16}/></button>
    </div>
  </>;
}

function RouteSummary({snapshot}:{snapshot:TripSnapshot}){
  const {trip,statistics}=snapshot;
  const places=new Map(tripPlaces(trip).map(p=>[p.id,p]));
  const stops=trip.days.flatMap(day=>stopsForDay(trip.stops,day.id)).map(s=>places.get(s.placeId)!);
  const names=stops.length<=6?stops.map(s=>s.name):[...stops.slice(0,3).map(s=>s.name),'…',stops.at(-1)!.name];
  return <article className="import-summary">
    {statistics.segments>0?<RouteThumbnail snapshot={snapshot}/>:<StopPreview stops={stops}/>}
    <h3>{trip.tripName}</h3>
    <div>{trip.days.length} 天 · {stops.length} 站
      {statistics.complete&&statistics.segments>0?' · '+formatDistance(statistics.distance):''}
    </div>
    <p>{names.map((name,i)=><span key={i}>{i>0?' → ':''}{name}</span>)}</p>
  </article>;
}

// If the share omitted roads, show only the places, without inventing a road line.
function StopPreview({stops}:{stops:Place[]}){
  const xs=stops.map(s=>s.coordinate.longitude),ys=stops.map(s=>s.coordinate.latitude);
  const x=Math.min(...xs),y=Math.min(...ys),width=Math.max(...xs)-x,height=Math.max(...ys)-y;
  const scale=Math.min(254/Math.max(width,.0001),78/Math.max(height,.0001));
  return <svg viewBox="0 0 300 120" role="img" aria-label="目的地位置缩略图">
    {stops.map((s,i)=><circle key={i} cx={150+(xs[i]-x-width/2)*scale} cy={60-(ys[i]-y-height/2)*scale}
      r="5" fill={i===0?'#197560':i===stops.length-1?'#d4733b':'#407db6'} stroke="white" strokeWidth="2"/>)}
  </svg>;
}
