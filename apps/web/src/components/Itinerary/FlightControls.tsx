import {useId,useState} from 'react';
import {ChevronDown,SlidersHorizontal} from 'lucide-react';
import {cities,displayCode,findAirports,weekOf,type Quote,carrier,emptyFilters} from '../../services/flights';

export function AirportField({label,value,onPick}:{label:string;value:string;onPick?:(code:string)=>void}){
  const [term,setTerm]=useState<string|null>(null);
  const [index,setIndex]=useState(0);
  const items=findAirports(term??'');
  const id=useId();
  function pick(code:string){onPick?.(code);setTerm(null);}
  return <div className="airport-field" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setTerm(null);}}>
    <label htmlFor={id}>{label}</label>
    <input id={id} role="combobox" aria-expanded={term!==null} aria-controls={id+'-list'}
      aria-activedescendant={term!==null&&items[index]?id+index:undefined}
      autoComplete="off" readOnly={!onPick} placeholder="城市 / 机场 / 三字码" title={onPick?'输入城市、机场或三字码，选择搜索结果':'随去程自动设置'}
      value={term??(cities[value]+' · '+displayCode(value))}
      onFocus={()=>{if(onPick){setTerm('');setIndex(0);}}}
      onClick={()=>{if(onPick&&term===null){setTerm('');setIndex(0);}}}
      onChange={e=>{setTerm(e.target.value);setIndex(0);}}
      onKeyDown={e=>{
        if(term===null)return;
        if(e.key==='Escape'){e.preventDefault();e.stopPropagation();setTerm(null);}
        if(e.key==='Enter'&&items[index]){e.preventDefault();pick(items[index].code);}
        if(e.key==='ArrowDown'||e.key==='ArrowUp'){
          e.preventDefault();const next=Math.max(0,Math.min(items.length-1,index+(e.key==='ArrowDown'?1:-1)));
          setIndex(next);document.getElementById(id+next)?.scrollIntoView({block:'nearest'});
        }
      }}/>
    {onPick&&<ChevronDown size={14}/>}
    {term!==null&&<div className="airport-menu" id={id+'-list'} role="listbox">
      {!items.length&&<small>未找到该机场</small>}
      {items.map((item,i)=><button key={item.code} tabIndex={-1} id={id+i} role="option" aria-selected={index===i}
        onMouseDown={e=>e.preventDefault()} onClick={()=>pick(item.code)}>
        {item.name}<small>{displayCode(item.code)}</small></button>)}
    </div>}
  </div>;
}

type CalendarProps={date:string;min:string;fares:Record<string,number>;url:(d:string)=>string|undefined;choose:(d:string,id?:string)=>void};
export function FareCalendar({date,min,fares,url,choose}:CalendarProps){
  const days=weekOf(date);
  const best=Math.min(...days.filter(d=>d>=min&&fares[d]).map(d=>fares[d]));
  if(!days.length)return null;
  return <div className="fare-calendar" aria-label="七日参考价">
    {days.map(d=>{
      const price=fares[d],low=price===best&&d>=min;
      return <button key={d} data-flight-query={d!==date&&d>=min?url(d):undefined}
        aria-pressed={d===date} disabled={d<min} data-low={low} aria-label={d+' '+(price?'¥'+price:'暂无报价')}
        onClick={e=>{if(d!==date)choose(d,e.currentTarget.dataset.request);}}>
        <span>{d.slice(5).replace('-','/')} 周{'日一二三四五六'[new Date(d+'T00:00:00Z').getUTCDay()]}</span>
        <strong>{price?'¥'+price:'—'}{low&&<em>低</em>}</strong>
      </button>;
    })}
  </div>;
}

type FilterProps={rows:Quote[];filters:typeof emptyFilters;change:(next:typeof emptyFilters)=>void};
export function FlightFilters({rows,filters,change}:FilterProps){
  const [open,setOpen]=useState(false);
  const carriers=new Map(rows.map(r=>[r.number.slice(0,2),carrier(r)]));
  const active=Object.values(filters).filter(Boolean).length;
  return <div className="flight-filters">
    <button aria-expanded={open} onClick={()=>setOpen(!open)}><SlidersHorizontal size={14}/>筛选{active?' · '+active:''}</button>
    {open&&<div className="filter-fields">
      <select aria-label="航空公司" value={filters.airline} onChange={e=>change({...filters,airline:e.target.value})}>
        <option value="">全部航司</option>
        {[...carriers].map(([code,name])=><option key={code} value={code}>{name} · {code}</option>)}
      </select>
      {(['depart','arrive'] as const).map(key=>{
        const label=key==='depart'?'起飞':'到达';
        return <select key={key} aria-label={label+'时段'} value={filters[key]} onChange={e=>change({...filters,[key]:e.target.value})}>
          <option value="">{label}时段</option>
          {['00–06','06–12','12–18','18–24'].map((s,i)=><option key={i} value={i}>{label} {s} 时</option>)}
        </select>;
      })}
      <input type="number" min="0" placeholder="最低 ¥" aria-label="最低票价" value={filters.min} onChange={e=>change({...filters,min:e.target.value})}/>
      <input type="number" min="0" placeholder="最高 ¥" aria-label="最高票价" value={filters.max} onChange={e=>change({...filters,max:e.target.value})}/>
      <button onClick={()=>change(emptyFilters)}>重置</button>
    </div>}
  </div>;
}
