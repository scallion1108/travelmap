import {useEffect, useRef, useState, type CSSProperties} from 'react';
import {ChevronLeft, ChevronRight, ChevronDown, ChevronUp, MapPinOff, GalleryHorizontal} from 'lucide-react';
import type {MemoryView} from './memory-view';
import {PhotoImage} from './PhotoImage';

type Props = {
  view:MemoryView;
  selectedId:string|null;
  select:(id:string)=>void;
};

export function MemoryTimeline({view,selectedId,select}:Props) {
  const {timeline,album}=view;
  const [collapsed,setCollapsed]=useState(false);
  const track=useRef<HTMLDivElement>(null);
  const index=timeline.findIndex(p=>p.id===selectedId);
  const [visible,setVisible]=useState<Set<number>>(new Set());
  useEffect(()=>{
    const root=track.current;
    if(!root)return;
    // Read blobs only near the viewport, even when an album has thousands of photos.
    const observer=new IntersectionObserver(entries=>{
      setVisible(old=>{
        const next=new Set(old);
        for(const entry of entries){
          const i=Number((entry.target as HTMLElement).dataset.index);
          if(entry.isIntersecting)next.add(i);else next.delete(i);
        }
        return next;
      });
    },{root,rootMargin:'0px 180px'});
    root.querySelectorAll('[data-index]').forEach(el=>observer.observe(el));
    return ()=>observer.disconnect();
  },[timeline,collapsed]);

  useEffect(()=>{
    const root=track.current;
    if(!root)return;
    if(index<0){root.scrollLeft=0;return;}
    const item=root.querySelector<HTMLElement>('[aria-pressed="true"]');
    if(item)root.scrollTo({left:item.offsetLeft-(root.clientWidth-item.offsetWidth)/2,behavior:'smooth'});
  },[timeline,index,collapsed]);

  function step(direction:number) {
    const next=index<0 ? (direction>0 ? 0 : timeline.length-1) : index+direction;
    if(timeline[next])select(timeline[next].id);
  }
  const Toggle=collapsed?ChevronUp:ChevronDown;
  return <section className="memory-timeline" aria-label="照片时间轴"
    style={{'--album-color':album?.color??'#287363'} as CSSProperties}>
    <div className="timeline-heading">
      <button aria-expanded={!collapsed} onClick={()=>setCollapsed(!collapsed)}>
        <GalleryHorizontal size={16}/>照片时间轴<Toggle size={14}/>
      </button>
      <span>{album?.sort==='manual'?'手动顺序':'拍摄时间'} · {timeline.length} 张</span>
      <div className="timeline-pager">
        {index>=0&&<span>{index+1} / {timeline.length}</span>}
        <button aria-label="时间轴上一张" disabled={index===0} onClick={()=>step(-1)}><ChevronLeft size={16}/></button>
        <button aria-label="时间轴下一张" disabled={index===timeline.length-1} onClick={()=>step(1)}><ChevronRight size={16}/></button>
      </div>
    </div>
    {!collapsed&&<div className="timeline-track" ref={track} onKeyDown={e=>{
      if(e.key!=='ArrowRight'&&e.key!=='ArrowLeft')return;
      e.preventDefault();
      const i=Number((e.target as HTMLElement).closest('button')?.dataset.index);
      const next=i+(e.key==='ArrowRight'?1:-1);
      if(timeline[next]){
        track.current?.querySelector<HTMLButtonElement>('[data-index="'+next+'"]')?.focus({preventScroll:true});
        select(timeline[next].id);
      }
    }}>
      {timeline.map((photo,i)=>{
        const date=photo.capturedAt.slice(0,10),time=photo.capturedAt.slice(11,16);
        const newDay=!i||timeline[i-1].capturedAt.slice(0,10)!==date;
        return <div className="timeline-item" key={photo.id}>
          {newDay&&<time className="timeline-day" dateTime={date||undefined}>
            {date?<><strong>{date.slice(5).replace('-','/')}</strong>{date.slice(0,4)}</>:'日期未知'}
          </time>}
          <button data-index={i} aria-pressed={selectedId===photo.id} onClick={()=>select(photo.id)}
            title={[photo.title,date,time,!photo.coordinate?'待定位':''].filter(Boolean).join(' · ')}
            aria-label={[photo.title,date,time,!photo.coordinate?'待定位':''].filter(Boolean).join(' ')}>
            {visible.has(i)&&<PhotoImage id={photo.id} alt=""/>}
            <span>{photo.coordinate?time||'时间未知':<><MapPinOff size={11}/>待定位</>}</span>
          </button>
        </div>;
      })}
    </div>}
  </section>;
}
