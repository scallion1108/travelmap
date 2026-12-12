import {useEffect,useId,useLayoutEffect,useRef,useState} from 'react';
import {CalendarDays,ChevronLeft,ChevronRight} from 'lucide-react';

type Props={
  label:string; caption?:string; placeholder?:string; value:string;
  onChange:(date:string)=>void; min?:string; max?:string; disabled?:boolean;
  marked?:Set<string>; initialDate?:string;
};
const two=(n:number)=>String(n).padStart(2,'0');
const iso=(d:Date)=>[String(d.getFullYear()).padStart(4,'0'),two(d.getMonth()+1),two(d.getDate())].join('-');
const week=['一','二','三','四','五','六','日'];

export function DateField({label,caption,placeholder='选择日期',value,onChange,min,max,disabled,marked,initialDate}:Props){
  const id=useId(),panel=useRef<HTMLDivElement>(null),field=useRef<HTMLDivElement>(null);
  const [open,setOpen]=useState(false);
  const today=iso(new Date());
  const [month,setMonth]=useState(today.slice(0,7));
  const year=Number(month.slice(0,4)),number=Number(month.slice(5));
  const first=new Date(month+'-01T12:00:00');
  const offset=(first.getDay()+6)%7;
  const end=new Date(first);
  end.setMonth(end.getMonth()+1,0);
  const count=end.getDate();
  const lower=min||'0001-01-01',upper=max||'9999-12-31';
  const enabled=(date:string)=>date>=lower&&date<=upper;
  const native=typeof HTMLElement.prototype.showPopover!=='function';
  function show(){
    if(native||disabled||panel.current?.matches(':popover-open'))return;
    const latest=marked?.size?[...marked].sort().at(-1):null;
    const start=value||initialDate||latest||today;
    setMonth((start<lower?lower:start>upper?upper:start).slice(0,7));
    setOpen(true);
  }
  function pick(date:string){
    panel.current?.hidePopover();
    onChange(date);
    field.current?.querySelector('button')?.focus({preventScroll:true});
  }
  useLayoutEffect(()=>{
    if(!open)return;
    const el=panel.current!,anchor=field.current!;
    if(!el.matches(':popover-open'))el.showPopover();
    function place(){
      const box=anchor.getBoundingClientRect(),w=el.offsetWidth,h=el.offsetHeight;
      const y=box.bottom+8+h<=innerHeight-10?box.bottom+8:box.top-h-8;
      el.style.left=Math.max(10,Math.min(box.left,innerWidth-w-10))+'px';
      el.style.top=Math.max(10,y)+'px';
    }
    place();
    window.addEventListener('resize',place);
    window.addEventListener('scroll',place,true);
    return ()=>{window.removeEventListener('resize',place);window.removeEventListener('scroll',place,true);};
  },[open,month]);
  useEffect(()=>{
    const el=panel.current;
    if(!el)return;
    const sync=()=>setOpen(el.matches(':popover-open'));
    el.addEventListener('toggle',sync);
    return ()=>el.removeEventListener('toggle',sync);
  },[]);
  function shift(n:number){
    const next=new Date(first);
    next.setMonth(next.getMonth()+n);
    return iso(next).slice(0,7);
  }
  return <div className="date-field">
    <label htmlFor={id}>{caption??label}</label>
    <div className="date-control" ref={field}>
      <input id={id} aria-label={label} type="date" disabled={disabled} min={min||undefined} max={max} value={value}
        onClick={show} onKeyDown={e=>{if(!native&&e.altKey&&e.key==='ArrowDown'){e.preventDefault();show();}}}
        onChange={e=>onChange(e.target.value)}/>
      {!value&&!native&&<span aria-hidden="true">{placeholder}</span>}
      {!native&&<button type="button" aria-label="打开日历" aria-expanded={open} aria-haspopup="dialog"
        disabled={disabled} onClick={show}><CalendarDays size={17}/></button>}
    </div>
    {!native&&<div ref={panel} className="tm-calendar" popover="auto" role="dialog" aria-label="选择日期">
      {open&&<>
        <div className="cal-nav">
          <button type="button" aria-label="上个月" disabled={month<=lower.slice(0,7)} onClick={()=>setMonth(shift(-1))}><ChevronLeft size={17}/></button>
          <select aria-label="年份" value={year} onChange={e=>{
            const next=e.target.value.padStart(4,'0')+'-'+two(number);
            setMonth(next<lower.slice(0,7)?lower.slice(0,7):next>upper.slice(0,7)?upper.slice(0,7):next);
          }}>
            {Array.from({length:201},(_,i)=>year-100+i).filter(y=>y>=Number(lower.slice(0,4))&&y<=Number(upper.slice(0,4))).map(y=>
              <option key={y} value={y}>{y} 年</option>)}
          </select>
          <select aria-label="月份" value={number} onChange={e=>setMonth(month.slice(0,5)+two(+e.target.value))}>
            {Array.from({length:12},(_,i)=>{
              const key=month.slice(0,5)+two(i+1);
              return <option key={i} value={i+1} disabled={key<lower.slice(0,7)||key>upper.slice(0,7)}>{i+1} 月</option>;
            })}
          </select>
          <button type="button" aria-label="下个月" disabled={month>=upper.slice(0,7)} onClick={()=>setMonth(shift(1))}><ChevronRight size={17}/></button>
        </div>
        <div className="cal-days">
          {week.map(d=><span key={d}>{d}</span>)}
          {Array.from({length:count},(_,i)=>{
            const day=month+'-'+two(i+1),hasPhotos=marked?.has(day);
            return <button type="button" key={day} style={i?undefined:{gridColumnStart:offset+1}}
              aria-label={day} title={hasPhotos?'有照片':day} aria-current={day===today?'date':undefined}
              aria-pressed={value===day} data-marked={hasPhotos} disabled={!enabled(day)}
              onClick={()=>pick(day)}>{i+1}</button>;
          })}
        </div>
        <div className="cal-footer">
          <button type="button" disabled={!value} onClick={()=>pick('')}>清除</button>
          {!!marked?.size&&<span>有照片</span>}
          <button type="button" disabled={!enabled(today)} onClick={()=>pick(today)}>今天</button>
        </div>
      </>}
    </div>}
  </div>;
}
