import {useEffect,useLayoutEffect,useMemo,useRef,useState,type CSSProperties} from 'react';
import {ChevronLeft,ChevronRight,Play,Pause,RotateCcw,X,ZoomIn,ZoomOut,MapPin} from 'lucide-react';
import {useMemories} from './store';
import {memoryView} from './memory-view';
import {PhotoImage} from './PhotoImage';
import {storyboard,photoShare,replayTiming,remainingTiming,speeds,type ReplayRate} from './storyboard';
import {replayTrack} from './replay-track';
import {ReplayPhotos,useSlides} from './ReplayPhotos';
import {ReplayMap} from './ReplayMap';
import type {MemoryView} from './memory-view';
import type {Photo} from './model';
import './replay.css';

// The original photo can be displayed before the local city index is ready.
function ViewerLocation({photo}:{photo:Photo}){
  const [lookup,setLookup]=useState<typeof import('./footprints')>();
  useEffect(()=>{
    if(photo.coordinate&&!lookup)void import('./footprints').then(setLookup).catch(()=>{});
  },[!!photo.coordinate,lookup]);
  const c=photo.coordinate;
  const coordinates=c?c.longitude.toFixed(5)+', '+c.latitude.toFixed(5):'未定位';
  return <span title={coordinates}><MapPin size={14}/>{lookup?.photoPlace(photo).name??coordinates}</span>;
}

export function JourneyViewer({start,onClose}:{start:string|null;onClose:()=>void}){
  const {data,albumId,date,filter,view:mode}=useMemories();
  const replay=start===null;
  const view=useMemo(()=>memoryView(data,albumId,true,filter,date),[data,albumId,filter,date]);
  const photos=useMemo(()=>{
    if(start&&!view.active.has(start))return data.photos.filter(p=>p.id===start);
    if(!replay&&!view.album&&mode==='wall')
      return [...view.timeline].sort((a,b)=>b.capturedAt.localeCompare(a.capturedAt));
    return view.timeline;
  },[view,start,replay,mode,data]);
  if(replay)return <TravelReplay view={view} onClose={onClose}/>;
  return <Gallery photos={photos} start={start} name={view.album?.name} onClose={onClose}/>;
}

function useDialog(){
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const el=ref.current!;
    el.showModal();
    return ()=>el.close();
  },[]);
  return ref;
}

function Caption({photo}:{photo:Photo}){
  return <figcaption className="viewer-info" aria-live="polite">
    <h2>{photo.title}</h2>
    <div>
      <time>{photo.capturedAt.replace('T',' ').slice(0,16)||'拍摄时间未知'}{photo.capturedTimeSource==='file'?' · 文件时间 UTC':''}</time>
      <ViewerLocation photo={photo}/>
    </div>
    {photo.notes&&<p>{photo.notes}</p>}
  </figcaption>;
}

export function Gallery({photos,start,name,onClose}:{photos:Photo[];start:string;name?:string;onClose:()=>void}){
  const [index,setIndex]=useState(()=>Math.max(0,photos.findIndex(p=>p.id===start)));
  const [zoom,setZoom]=useState(false);
  const photo=photos[index];
  const step=(delta:number)=>{setZoom(false);setIndex(i=>(i+delta+photos.length)%photos.length);};
  return <dialog ref={useDialog()} className="journey-viewer" aria-label="照片大图"
    onCancel={e=>{e.preventDefault();onClose();}}
    onKeyDown={e=>{
      if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();step(e.key==='ArrowRight'?1:-1);}
    }}>
    <div className="viewer-top">
      <strong>{name||'全部旅行记忆'}</strong><span>{index+1} / {photos.length}</span>
      <button aria-label={zoom?'适应窗口':'放大照片'} onClick={()=>setZoom(!zoom)}>{zoom?<ZoomOut/>:<ZoomIn/>}</button>
      <button autoFocus aria-label="关闭大图" onClick={onClose}><X/></button>
    </div>
    <figure className="memory-lightbox">
      <div className="viewer-stage">
        <div key={photo.id} className={'viewer-photo'+(zoom?' zoomed':'')} onDoubleClick={()=>setZoom(!zoom)}>
          <PhotoImage id={photo.id} original alt={photo.title}/>
        </div>
      </div>
      <Caption photo={photo}/>
    </figure>
    <div className="viewer-controls">
      <button aria-label="上一张" disabled={photos.length<2} onClick={()=>step(-1)}><ChevronLeft/></button>
      <button aria-label="下一张" disabled={photos.length<2} onClick={()=>step(1)}><ChevronRight/></button>
    </div>
  </dialog>;
}

function TravelReplay({view,onClose}:{view:MemoryView;onClose:()=>void}){
  const photos=view.timeline,last=photos.length-1;
  const [target,setTarget]=useState(-1);
  const [playing,setPlaying]=useState(true);
  const [rate,setRate]=useState<ReplayRate>(speeds[0].rate);
  const [zoom,setZoom]=useState(false);
  const [idle,setIdle]=useState(false);
  const [cities,setCities]=useState<number>();
  const dialog=useDialog();
  const stage=useRef<HTMLDivElement>(null);
  const [aspect,setAspect]=useState(1.85);
  useLayoutEffect(()=>{
    const observer=new ResizeObserver(([entry])=>{
      const {width,height}=entry.contentRect;
      if(width&&height)setAspect(width/height);
    });
    observer.observe(stage.current!);
    return ()=>observer.disconnect();
  },[]);
  const data=useMemories(s=>s.data);
  const shots=useMemo(()=>storyboard(photos),[photos]);
  const track=useMemo(()=>replayTrack(data,view,shots),[data,view,shots]);
  const {current,slides}=useSlides(photos,shots,Math.max(view.points.length?-1:0,Math.min(target,last)));
  const overview=target<0||current<0?'intro':target>last?'end':null;
  const index=overview==='intro'?-1:current;
  const share=photoShare(shots[Math.max(index,0)].ratio,aspect);
  const photo=photos[index];
  const title=view.album?.name||'全部旅行记忆';
  const dates=useMemo(()=>[...new Set(photos.map(p=>p.capturedAt.slice(0,10)).filter(Boolean))].sort(),[photos]);
  const timer=useRef(0);
  function wake(){
    setIdle(false);
    window.clearTimeout(timer.current);
    timer.current=window.setTimeout(()=>setIdle(true),3000);
  }
  useEffect(()=>{
    const pause=()=>{if(document.hidden)setPlaying(false);};
    wake();
    document.addEventListener('visibilitychange',pause);
    return ()=>{window.clearTimeout(timer.current);document.removeEventListener('visibilitychange',pause);};
  },[]);
  useEffect(()=>{
    let active=true;
    void import('./footprints').then(m=>{if(active)setCities(m.footprintSummary(photos).cities);}).catch(()=>{});
    return ()=>{active=false;};
  },[photos]);
  // The clock starts only after an image has decoded. Pause preserves remaining time.
  const clock=useRef({target:-1,time:replayTiming(shots,-1)});
  useEffect(()=>{
    if(clock.current.target!==target)clock.current={target,time:replayTiming(shots,target)};
    if(!playing||target>=0&&target<=last&&current!==target)return;
    const {time}=clock.current;
    const started=performance.now();
    const next=window.setTimeout(()=>{
      if(target>last)setPlaying(false);
      else setTarget(target+1);
    },time.fixed+time.hold/rate);
    return ()=>{
      window.clearTimeout(next);
      clock.current.time=remainingTiming(time,performance.now()-started,rate);
    };
  },[target,playing,current,last,shots,rate]);
  function step(i:number){
    wake();setPlaying(false);setZoom(false);
    setTarget(Math.max(0,Math.min(last,i)));
  }
  const restart=target>last;
  function replay(){wake();setZoom(false);setTarget(-1);setPlaying(true);}
  function toggle(){
    if(restart)return replay();
    wake();setZoom(false);
    setPlaying(p=>!p);
  }
  function magnify(){wake();setPlaying(false);setZoom(!zoom);}
  const label=restart?'重新播放':playing?'暂停回放':'继续回放';
  const Icon=restart?RotateCcw:playing?Pause:Play;
  return <dialog ref={dialog} aria-label="旅行回放" className="journey-viewer story" data-scene={overview??'photo'}
    data-idle={playing&&idle&&!overview} onPointerMove={wake} onPointerDown={wake}
    onCancel={e=>{e.preventDefault();onClose();}}
    onKeyDown={e=>{
      wake();
      if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
        e.preventDefault();step(target+(e.key==='ArrowRight'?1:-1));
      }
      if(e.key===' '){e.preventDefault();toggle();}
    }}>
    <div className="viewer-top">
      <strong>{title}</strong>
      <span>{Math.max(1,index+1)} / {photos.length}</span>
      {!overview&&<button aria-label={zoom?'适应窗口':'放大照片'} onClick={magnify}>{zoom?<ZoomOut/>:<ZoomIn/>}</button>}
      <button autoFocus aria-label="退出回放" onClick={onClose}><X/></button>
    </div>
    <figure className="memory-lightbox">
      <div ref={stage} className={'story-stage'+(view.points.length?' has-map':'')+(zoom?' zoom':'')}
        style={{'--share':share*100+'%'} as CSSProperties}>
        {!!view.points.length&&<ReplayMap timeline={photos} shots={shots} track={track} share={share} index={index} overview={overview}/>}
        <ReplayPhotos slides={slides} photos={photos} shots={shots} zoom={zoom} playing={playing} magnify={magnify}/>
        {overview==='intro'&&<div className="story-title">
          <h2>{title}</h2>
          <p>{dates.length?[dates[0],...(dates.length>1?[dates.at(-1)]:[])].join(' — '):photos.length+' 张照片'}</p>
        </div>}
      </div>
      {overview==='end'?<figcaption className="story-summary">
        <span aria-live="polite">{dates.length>0&&dates.length+' 天 · '}{!!cities&&cities+' 座城市 · '}{photos.length} 张照片</span>
        <button onClick={replay}><RotateCcw size={15}/>再次回放</button>
      </figcaption>:photo?<Caption photo={photo}/>:<figcaption className="viewer-info"/>}
    </figure>
    <div className="viewer-controls">
      <button aria-label="上一张" disabled={target<=0} onClick={()=>step(target-1)}><ChevronLeft/></button>
      <button className="viewer-play" aria-label={label} title={label} onClick={toggle}><Icon size={19}/></button>
      <button aria-label="下一张" disabled={target>=last} onClick={()=>step(target+1)}><ChevronRight/></button>
      {!playing&&target===last&&<button aria-label="重新播放" title="重新播放" onClick={replay}><RotateCcw size={18}/></button>}
      <input type="range" aria-label="回放进度" min={1} max={photos.length} value={Math.max(1,Math.min(target+1,photos.length))} onChange={e=>step(Number(e.target.value)-1)}/>
      <div className="replay-speed" role="group" aria-label="播放速度" onFocus={wake}>
        {speeds.map(option=><button key={option.rate} type="button" aria-pressed={rate===option.rate}
          title={'播放速度 · '+option.label+'档（'+option.rate+'×）'}
          onClick={()=>{wake();setRate(option.rate);}}>{option.label}</button>)}
      </div>
    </div>
  </dialog>;
}
