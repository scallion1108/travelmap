import {useEffect,useId,useRef,useState} from 'react';
import {Ellipsis,Share2,type LucideIcon} from 'lucide-react';
import type {TripSnapshot} from '../../stores/route-library-store';
import {ShareDialog} from './ShareDialog';
import './more-actions.css';

interface Action {
  text:string;
  icon:LucideIcon;
  run:(button:HTMLButtonElement)=>void;
  danger?:boolean;
  disabled?:boolean;
}

export function MoreActions({label,snapshot,actions,onOpen}:{
  label:string;
  snapshot?:TripSnapshot;
  actions:Action[];
  onOpen?:()=>void;
}){
  const id=useId();
  const trigger=useRef<HTMLButtonElement>(null);
  const menu=useRef<HTMLDivElement>(null);
  const [open,setOpen]=useState(false);
  const [sharing,setSharing]=useState(false);
  const items:Action[]=snapshot?[
    {text:'分享行程',icon:Share2,disabled:!snapshot.trip.stops.length,run:()=>setSharing(true)},...actions
  ]:actions;

  // The top layer escapes the card's rounded clipping and the sidebar scrollport.
  function position(){
    const el=menu.current, button=trigger.current;
    if(!el||!button||el.matches(':popover-open'))return;
    onOpen?.();
    const rect=button.getBoundingClientRect();
    const below=innerHeight-rect.bottom-14, above=rect.top-14;
    const up=below<items.length*40+28&&above>below;
    el.dataset.side=up?'up':'down';
    el.style.right=Math.max(8,Math.min(innerWidth-192,innerWidth-rect.right))+'px';
    el.style.maxHeight=Math.max(0,up?above:below)+'px';
    el.style.top=up?'auto':rect.bottom+6+'px';
    el.style.bottom=up?innerHeight-rect.top+6+'px':'auto';
  }

  useEffect(()=>{
    if(!open)return;
    function dismiss(event:Event){
      if(event.target!==menu.current)menu.current?.hidePopover();
    }
    window.addEventListener('resize',dismiss);
    document.addEventListener('scroll',dismiss,true);
    return ()=>{
      window.removeEventListener('resize',dismiss);
      document.removeEventListener('scroll',dismiss,true);
    };
  },[open]);

  return <>
    <button ref={trigger} className="more-trigger" type="button" aria-label={label} title={label}
      aria-expanded={open} aria-controls={id} popoverTarget={id} onClick={position}>
      <Ellipsis size={19}/>
    </button>
    <div id={id} ref={menu} className="more-actions" popover="auto" role="group" aria-label={label}
      onToggle={e=>{
        const visible=e.currentTarget.matches(':popover-open');
        setOpen(visible);
        if(visible)e.currentTarget.querySelector<HTMLButtonElement>('button:enabled')?.focus({preventScroll:true});
      }}
      onKeyDown={e=>{
        if(e.key==='Escape'){e.stopPropagation();return;}
        if(!['ArrowDown','ArrowUp','Home','End'].includes(e.key))return;
        e.preventDefault();
        const buttons=Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('button:enabled'));
        const current=buttons.indexOf(document.activeElement as HTMLButtonElement);
        const index=e.key==='Home'?0:e.key==='End'?buttons.length-1:current+(e.key==='ArrowDown'?1:-1);
        buttons[(index+buttons.length)%buttons.length]?.focus();
      }}>
      {items.map(({text,icon:Icon,run,disabled,danger})=>
        <button key={text} type="button" className={danger?'destructive':undefined} disabled={disabled}
          onClick={e=>{
            run(e.currentTarget);
            menu.current?.hidePopover();
          }}>
          <Icon size={16} aria-hidden="true"/>{text}
        </button>)}
    </div>
    {sharing&&snapshot&&<ShareDialog source={snapshot} onClose={()=>setSharing(false)}/>}
  </>;
}
