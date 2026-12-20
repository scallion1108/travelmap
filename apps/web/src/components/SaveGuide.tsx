import {flushPlanner,usePlannerStatus} from '../services/planner-storage';
import {useLayoutEffect,useRef} from 'react';
import {Camera,Check,FolderOpen,Star} from 'lucide-react';
import {create} from 'zustand';
import './save-guide.css';

const destinations={
  shared:{target:'favorites',Icon:Star,label:'已收藏路线',path:'收藏 › 路线收藏'},
  place:{target:'favorites',Icon:Star,label:'已收藏地点',path:'收藏'},
  draftUpdate:{target:'drafts',Icon:FolderOpen,label:'已更新',path:'草稿'},
  route:{target:'drafts',Icon:FolderOpen,label:'已保存',path:'草稿'},
  stop:{target:'editor',Icon:Star,label:'已加入',path:'我的行程'},
  plan:{target:'plans',Icon:FolderOpen,label:'已加入',path:'计划'},
  update:{target:'plans',Icon:FolderOpen,label:'已更新',path:'计划'},
  memory:{target:'memories',Icon:Camera,label:'已生成相册',path:'旅行记忆 › 我的相册'},
};
type Guide={kind:keyof typeof destinations;from:DOMRect};
const useGuide=create<{guide:Guide|null}>(()=>({guide:null}));

// Capture the starting position before a successful save replaces its card.
export async function showSaveGuide(kind:Guide['kind'],from:DOMRect){
  if(kind!=='memory'){
    await flushPlanner();
    if(usePlannerStatus.getState().phase!=='saved')return;
  }
  useGuide.setState({guide:{kind,from}});
}

function visibleRect(selector:string){
  const rect=document.querySelector(selector)?.getBoundingClientRect();
  if(rect&&rect.width&&rect.height&&rect.right>0&&rect.bottom>0&&rect.left<innerWidth&&rect.top<innerHeight)return rect;
}

export function SaveGuide(){
  const guide=useGuide(s=>s.guide);
  const badge=useRef<HTMLSpanElement>(null);
  const note=useRef<HTMLDivElement>(null);
  const ring=useRef<HTMLSpanElement>(null);
  useLayoutEffect(()=>{
    if(!guide||!note.current||!badge.current||!ring.current)return;
    const {from,kind}=guide;
    const target=visibleRect('[data-save-target="'+destinations[kind].target+'"]')??visibleRect('.panel-toggle');
    const x=target?target.left+target.width/2:innerWidth/2;
    const y=target?target.top+target.height/2:60;
    const toast=note.current;
    const motion=!matchMedia('(prefers-reduced-motion: reduce)').matches&&!!toast.animate;
    const animations:Animation[]=[];
    const left=Math.max(10,Math.min(innerWidth-toast.offsetWidth-10,x-toast.offsetWidth/2));
    const top=target&&target.bottom+toast.offsetHeight+18>innerHeight?
      target.top-toast.offsetHeight-10:(target?.bottom??60)+10;
    Object.assign(toast.style,{left:left+'px',top:Math.max(10,top)+'px'});
    const duration=motion&&target&&kind!=='update'&&kind!=='draftUpdate'?580:0;
    if(motion&&target){
      const sx=from.left+from.width/2,sy=from.top+from.height/2;
      const dx=x-sx,dy=y-sy;
      // Sample a curved path. Bend sideways for a nearly vertical trip up the sidebar.
      const bend=Math.min(100,Math.hypot(dx,dy)*.26);
      const vertical=Math.abs(dy)>Math.abs(dx);
      const arcX=vertical?(sx<innerWidth/2?bend:-bend):0;
      const arcY=vertical?0:-Math.min(bend,Math.max(0,Math.min(y,sy)-24));
      const frames=Array.from({length:25},(_,i)=>{
        const t=i/24,arc=4*t*(1-t);
        const cx=sx+dx*t+arc*arcX,cy=sy+dy*t+arc*arcY;
        const scale=.78+.52*arc-.45*t;
        return {transform:`translate3d(${cx}px,${cy}px,0) translate(-50%,-50%) scale(${scale}) rotate(${arc*14}deg)`,
          opacity:Math.min(1,(1-t)*9)};
      });
      if(duration)animations.push(badge.current.animate(frames,{duration,easing:'cubic-bezier(.25,.55,.52,1)'}));
      Object.assign(ring.current.style,{left:target.left+'px',top:target.top+'px',width:target.width+'px',height:target.height+'px'});
      animations.push(ring.current.animate([
        {opacity:0,transform:'scale(.85)'},{opacity:1,transform:'scale(1.02)',offset:.26},
        {opacity:0,transform:'scale(1.18)'}
      ],{delay:duration-100,duration:540,easing:'ease-out'}));
    }
    if(motion)animations.push(toast.animate([
      {opacity:0,transform:'translateY(-5px)'},{opacity:1,transform:'translateY(0)',offset:.09},
      {opacity:1,offset:.87},{opacity:0}
    ],{delay:Math.max(0,duration-80),duration:2200,fill:'both'}));
    const clear=()=>useGuide.setState({guide:null});
    const timer=window.setTimeout(clear,duration+2200);
    window.addEventListener('pointerdown',clear,true);
    window.addEventListener('keydown',clear,true);
    window.addEventListener('resize',clear);
    return ()=>{
      animations.forEach(a=>a.cancel());
      clearTimeout(timer);
      window.removeEventListener('pointerdown',clear,true);
      window.removeEventListener('keydown',clear,true);
      window.removeEventListener('resize',clear);
    };
  },[guide]);
  if(!guide)return null;
  const {Icon,label,path}=destinations[guide.kind];
  return <div className="save-guide" data-kind={guide.kind}>
    <span ref={badge} aria-hidden="true" className="save-guide-badge"><Icon size={19} fill={Icon===Star?'currentColor':'none'}/></span>
    <span ref={ring} aria-hidden="true" className="save-guide-ring"/>
    <div className="save-guide-note" ref={note} role="status"><Check size={15} aria-hidden="true"/>{label}<strong>{path}</strong></div>
  </div>;
}
