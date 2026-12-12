import {useLayoutEffect,useMemo,useRef} from 'react';
import type {Map as GLMap} from 'maplibre-gl';
import {PhotoImage} from './PhotoImage';
import type {Photo} from './model';
import {ease} from './storyboard';
import {drawTrail} from './replay-ink';
import type {Track} from './replay-track';
import './memory-map.css';

type Props={map:GLMap;track:Track;timeline:Photo[];index:number;overview:'intro'|'end'|null;
  motion:{ms:number;power:number};pendingFrom:number};

export function ReplayTrail({map,track,timeline,index,overview,motion,pendingFrom}:Props){
  const canvas=useRef<HTMLCanvasElement>(null);
  const pins=useRef<HTMLDivElement>(null);
  const {stops,legs,at}=track;
  const current=overview?-1:at[index];
  const history=useMemo(()=>stops.filter(s=>s.indices[0]<=index).map((s,id)=>{
    // On a return trip leave the previous cover visible until the camera settles.
    const waiting=id===current&&pendingFrom>=0;
    const pending=waiting&&s.indices[0]>=pendingFrom;
    const last=waiting&&!pending?pendingFrom-1:index;
    const seen=s.indices.filter(i=>i<=last);
    return {first:s.indices[0],pending,count:seen.length,frames:seen.slice(-3).reverse()};
  }),[stops,index,current,pendingFrom]);

  useLayoutEffect(()=>{
    const el=canvas.current!,ctx=el.getContext('2d')!;
    const nodes=Array.from(pins.current!.children) as HTMLDivElement[];
    const start=performance.now();
    let frame=0;
    function draw(){
      const w=el.clientWidth,h=el.clientHeight,dpr=window.devicePixelRatio;
      if(!w||!h)return;
      const width=Math.round(w*dpr),height=Math.round(h*dpr);
      if(el.width!==width||el.height!==height){el.width=width;el.height=height;}
      ctx.setTransform(dpr,0,0,dpr,0,0);
      ctx.clearRect(0,0,w,h);
      const time=performance.now()-start;
      const t=motion.ms?ease(Math.min(1,time/motion.ms),motion.power):1;
      const preview=overview?.96:index===0?.22+.74*(1-t):.22;
      const points=stops.map(({position:p})=>map.project([p.longitude,p.latitude]));
      // Draw the upcoming route under the travelled one, including on return trips.
      for(const future of [true,false]){
        for(const leg of legs){
          if((leg.end>index)!==future)continue;
          const progress=overview?1:future?0:leg.end===index?t:1;
          drawTrail(ctx,leg,points[leg.from],points[leg.to],w,h,progress,preview);
        }
      }
      nodes.forEach((node,i)=>{
        const {x,y}=points[i];
        node.style.transform='translate3d('+x+'px,'+y+'px,0)';
      });
    }
    function tick(){
      draw();
      if(performance.now()-start<motion.ms)frame=requestAnimationFrame(tick);
    }
    // While MapLibre is moving it drives the updates. Finish any remaining
    // growth even if a resize or an unchanged camera ends the move early.
    const resume=()=>{cancelAnimationFrame(frame);tick();};
    const moving=()=>{cancelAnimationFrame(frame);draw();};
    tick();
    map.on('move',moving);
    map.on('moveend',resume);
    map.on('resize',resume);
    return ()=>{
      cancelAnimationFrame(frame);
      map.off('move',moving);
      map.off('moveend',resume);
      map.off('resize',resume);
    };
  },[map,stops,legs,index,overview,motion]);

  return <>
    <canvas className="memory-directions replay-ink" ref={canvas} aria-hidden="true"
      data-count={legs.length} data-overnight={legs.filter(leg=>leg.crossDay).length}/>
    <div className="replay-pins" ref={pins}>
      {history.map(({first,count,frames,pending},i)=>
        <div key={first} className={'replay-pin'+(current===i&&pendingFrom<0?' current':'')} data-count={count}
          data-pending={pending}>
          <div className="memory-pin">
            {frames.map((n,depth)=><span key={timeline[n].id} className={'pin-frame frame-'+depth}>
              <PhotoImage id={timeline[n].id} alt={timeline[n].title}/>
            </span>)}
            {count>1&&<span className="pin-count">{count}</span>}
          </div>
        </div>)}
    </div>
  </>;
}
