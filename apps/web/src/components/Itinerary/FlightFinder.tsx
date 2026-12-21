import {localNamespace} from '../../account/auth';
import {useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {ArrowLeftRight,Bookmark,ChevronRight,Search,Plane,X} from 'lucide-react';
import {parseList,type Flight} from '../../../../../extensions/flight-reader/parser.js';
import {usePlacesStore} from '../../stores/places-store';
import {AirportField,FareCalendar,FlightFilters} from './FlightControls';
import {cities,ctripUrl,isQuote,quoteId,readSaved,cityCode,matchesAirport,emptyFilters,matchesFilters,returnLeg,carrier,weekOf,type TripMode,type Query,type Quote} from '../../services/flights';
import {dayDate,validStartDate} from '../../services/trip-days';
import {DateField} from '../DateField';
import './flights.css';

export function FlightFinder(){
  const [open,setOpen]=useState(false);
  const p=usePlacesStore();
  const day=p.routeViewMode==='overview'?0:p.days.findIndex(d=>d.id===p.activeDayId);
  return <>
    {!p.readOnly&&<button className="flight-entry" onClick={()=>setOpen(true)}><Plane size={16}/>机票比价<ChevronRight size={15}/></button>}
    {open&&createPortal(<FlightDialog key={p.tripId} trip={p.tripId} day={day} initial={dayDate(p.startDate,day)} close={()=>setOpen(false)}/>,document.getElementById('root')!)}
  </>;
}

function FlightDialog({trip,initial,day,close}:{trip:string;initial:string;day:number;close:()=>void}){
  const dialog=useRef<HTMLDialogElement>(null);
  const today=new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Shanghai'});
  const storage=localNamespace('travelmap:flight-picks:'+trip);
  const [saved,setSaved]=useState(()=>readSaved(storage));
  const p=usePlacesStore();
  const [mode,setMode]=useState<TripMode>('single');
  const [inbound,setInbound]=useState(false);
  const [out,setOut]=useState<Query>({origin:'sha',destination:'ljg',date:initial>=today?initial:dayDate(today,1)});
  const [back,setBack]=useState<Query>({origin:'kmg',destination:'sha',date:dayDate(out.date,Math.max(0,p.days.length-1-day))});
  const returning=returnLeg(mode,out,back);
  const q=inbound?returning:out;
  const key=[q.origin,q.destination,q.date].join('/');
  const route=cityCode(q.origin)+'/'+cityCode(q.destination);
  const [filters,setFilters]=useState(emptyFilters);
  const [shifting,setShifting]=useState(false);
  const [calendar,setCalendar]=useState<Record<string,Record<string,number>>>({});
  const cache=useRef(new Map<string,Quote[]>());
  const minDate=inbound&&out.date>today?out.date:today;
  const anchor=inbound?p.days.length-1:mode==='single'?day:0;
  const proposed=dayDate(q.date,-anchor);
  const end=dayDate(proposed,p.days.length-1);
  const request=useRef('');
  const version=()=>document.documentElement.dataset.travelmapFlights;
  const [assistant,setAssistant]=useState(version);
  const localHelper=['127.0.0.1','localhost'].includes(location.hostname)&&location.port==='5173';
  const linked=/^0\.4\.\d+$/.test(assistant??'')||localHelper&&assistant==='0.3.0';
  const progress=useRef('');
  const [busy,setBusy]=useState(false);
  const [rows,setRows]=useState<Quote[]>([]);
  useEffect(()=>{
    const recent=cache.current.get(key);
    setRows(recent&&Date.now()-recent[0].captured<300000?recent:[]);
  },[key]);
  const [picks,showPicks]=useState(false);
  const [sort,setSort]=useState('price');
  const [message,setMessage]=useState('');
  const [paste,setPaste]=useState('');
  const [error,setError]=useState('');
  const received=useRef(false);
  const timer=useRef<number|undefined>(undefined);
  useEffect(()=>{
    dialog.current?.showModal();
    const observe=new MutationObserver(()=>setAssistant(version()));
    observe.observe(document.documentElement,{attributes:true,attributeFilter:['data-travelmap-flights']});
    setAssistant(version());
    window.addEventListener('pagehide',cancel);
    return ()=>{observe.disconnect();window.removeEventListener('pagehide',cancel);cancel();};
  },[]);

  function cancel(){
    window.clearTimeout(timer.current);
    if(request.current)window.dispatchEvent(new CustomEvent('travelmap:cancel-flight',{detail:request.current}));
    request.current='';
    setBusy(false);
  }
  function clearView(){
    cancel();setPaste('');setMessage('');showPicks(false);setFilters(emptyFilters);setShifting(false);
  }
  function update(patch:Partial<Query>){
    clearView();
    if(inbound)setBack({...back,...patch});
    else {
      setOut({...out,...patch});
      if(patch.date&&(!back.date||back.date<patch.date))setBack({...back,date:dayDate(patch.date,p.days.length-1)});
    }
  }
  function switchMode(next:TripMode){
    clearView();setMode(next);setInbound(false);
    if(next==='open'&&mode!=='open')setBack({...back,origin:out.destination});
  }
  function search(id:string){
    showPicks(false);setFilters(emptyFilters);setShifting(false);
    if(!linked||!id){setMessage('未连接新版机票助手，请重新加载扩展并刷新本页。');return;}
    request.current=id;
    progress.current='';
    received.current=false;
    setBusy(true);
    setMessage('正在查询直飞报价，加载缓慢时可能短暂显示携程窗口。');
    window.clearTimeout(timer.current);
    timer.current=window.setTimeout(()=>{
      cancel();
      setMessage(received.current?'查询超时，已保留收到的报价，航班可能不全。':'查询超时，未收到直飞报价。请稍后重试。');
    },27000);
  }
  function accept(items:Flight[],source:Quote['source']){
    const captured=Date.now();
    const list:Quote[]=items.slice(0,200).filter(Boolean).map(({number,depart,arrive,overnight,price,from,to,airline})=>
      ({...q,number,depart,arrive,overnight,price,from,to,airline,captured,source})).filter(isQuote)
      .filter(r=>matchesAirport(q.origin,r.from)&&matchesAirport(q.destination,r.to));
    const unique=[...new Map(list.map(row=>[quoteId(row),row])).values()];
    if(!unique.length){
      setMessage(items.length?'没有匹配所选机场的完整直飞报价，可改查全市机场。':'未识别到完整的直飞报价，请检查航班号、起降时间和价格。');
      return;
    }
    received.current=true;
    cache.current.set(key,unique);
    setRows(unique);setMessage('');
  }
  useEffect(()=>{
    function receive(e:MessageEvent){
      const d=e.data;
      if(!request.current||e.source!==window||e.origin!==location.origin||d?.type!=='travelmap:flights'||d.id!==request.current)return;
      if(Array.isArray(d.calendar)){
        const days=weekOf(q.date),fares:Record<string,number>={};
        for(const c of d.calendar.slice(0,7))if(c&&days.includes(c.date)&&Number.isInteger(c.price)&&c.price>0&&c.price<100000)fares[c.date]=c.price;
        if(Object.keys(fares).length)setCalendar(old=>({...old,[route]:{...old[route],...fares}}));
      }
      if(d.status==='empty'||d.status==='unparsed'){
        if(!received.current){
          progress.current=d.status;
          setMessage(d.status==='empty'?'正在加载航班，携程窗口可能短暂出现，无需操作。':'已看到票价，正在核对直飞航班号和起降时间…');
        }
        return;
      }
      if(d.status==='ok'&&Array.isArray(d.rows)){accept(d.rows,'page');return;}
      cancel();
      if(d.status==='done')return;
      if(received.current){
        setMessage('查询提前结束，已保留收到的报价，航班可能不全。');
        return;
      }
      if(d.status==='blocked')setMessage('携程限制了本次访问，未返回航班。可粘贴已打开页面的航班信息，或稍后再试。');
      else if(d.status==='reader-error')setMessage('读取页面出错，请重新加载机票助手并刷新本页。');
      else if(d.status==='verification')setMessage('携程要求登录或验证，本次查价已停止。可在携程完成验证后重试。');
      else if(d.status==='failed')setMessage('无法连接助手，请重新加载扩展并刷新本页。');
      else if(progress.current==='unparsed')setMessage('页面有报价，但没有识别出完整直飞航班。请粘贴包含航班号、起降时间和价格的卡片。');
      else setMessage(d.status==='closed'?'查价已停止。':'暂未获取到直飞报价，请稍后重试或粘贴航班信息。');
    }
    window.addEventListener('message',receive);
    return ()=>window.removeEventListener('message',receive);
  },[key]);
  function toggle(row:Quote){
    const rest=saved.filter(s=>quoteId(s)!==quoteId(row));
    const next=rest.length===saved.length?[row,...saved]:rest;
    try{localStorage.setItem(storage,JSON.stringify(next));setSaved(next);setError('');}
    catch{setError('无法保存备选，请检查浏览器存储空间。');}
  }
  const valid=validStartDate(q.date)&&q.date>=minDate&&cityCode(q.origin)!==cityCode(q.destination)
    &&(!inbound||validStartDate(out.date)&&out.date>=today);
  const source=picks?saved:rows;
  const list=source.filter(r=>matchesFilters(r,filters)).sort((a,b)=>sort==='price'?a.price-b.price:a.depart.localeCompare(b.depart));
  return <dialog ref={dialog} className="flight-dialog" aria-labelledby="flight-title" onCancel={close}>
    <header><h2 id="flight-title"><Plane size={20}/>机票比价</h2><button aria-label="关闭机票比价" onClick={close}><X size={19}/></button></header>
    <div className="flight-modes">
      {(['single','round','open'] as const).map(m=><button key={m} aria-pressed={mode===m} onClick={()=>switchMode(m)}>
        {{single:'单程',round:'往返',open:'异地往返'}[m]}</button>)}
      {mode!=='single'&&<small>按两张单程票分段查询</small>}
    </div>
    {mode!=='single'&&<div className="flight-legs">{[out,returning].map((leg,i)=>
      <button key={i} aria-pressed={inbound===!!i} onClick={()=>{clearView();setInbound(!!i);}}>
        {i?'返程':'去程'} · {cities[leg.origin]} → {cities[leg.destination]} {leg.date.slice(5)}
      </button>)}</div>}
    <div className="flight-form">
      <AirportField label="出发城市" value={q.origin} onPick={inbound&&mode==='round'?undefined:origin=>update({origin})}/>
      <button aria-label="交换出发和到达城市" disabled={inbound} onClick={()=>update({origin:q.destination,destination:q.origin})}><ArrowLeftRight size={17}/></button>
      <AirportField label="到达城市" value={q.destination} onPick={inbound?undefined:destination=>update({destination})}/>
      <DateField label="乘机日期" min={minDate} value={q.date} onChange={date=>update({date})}/>
      {localHelper||linked?<button className="flight-go" data-flight-query={valid&&linked&&!busy?ctripUrl(q):undefined}
        disabled={!valid||!linked||busy} onClick={e=>search(e.currentTarget.dataset.request||'')}>
        <Search size={15}/>{busy?'查询中':'查机票'}
      </button>:<button className="flight-go" disabled={!valid} onClick={()=>window.open(ctripUrl(q),'_blank','noopener,noreferrer')}>携程查价 ↗</button>}
    </div>
    {!valid&&<p role="alert">请选择不同的城市和有效的出发日期。</p>}
    {linked?<div className="fare-tools"><p className="flight-online">助手已连接 · 日历为全市参考价，可能含中转。列表仅显示直飞。</p>
      {valid&&validStartDate(proposed)&&validStartDate(end)&&proposed!==p.startDate&&
        <button onClick={()=>setShifting(!shifting)}>同步行程日期</button>}</div>:
      !localHelper?<small>可粘贴航班信息，或使用 TravelMap 0.4 机票助手在本站查价。</small>:<details className="flight-install" open><summary>{assistant?'请更新机票助手':'当前浏览器未连接机票助手'}</summary>
        在安装助手的 Edge 或 Chrome 中打开本页。扩展管理页点击助手的「重新加载」，确认版本为 0.4.1，再刷新本页。首次安装请选择「加载解压缩的扩展」，打开 <code>extensions/flight-reader</code>。
      </details>}
    {shifting&&<div className="flight-shift">
      <strong>第 {anchor+1} 天对齐 {q.date}</strong>
      <p>{p.startDate?'原出发日 '+p.startDate+'，':''}调整后 {proposed} 至 {end}。保留每日安排，已加航班日期不变。</p>
      <button onClick={()=>{p.setStartDate(proposed);setShifting(false);}}>确认调整</button>
      <button onClick={()=>setShifting(false)}>取消</button>
    </div>}
    {!picks&&valid&&linked&&<FareCalendar date={q.date} min={minDate} fares={calendar[route]??{}}
      url={date=>ctripUrl({...q,date})} choose={(date,id)=>{update({date});if(id)search(id);}}/>}
    <div className="flight-tabs">
      <button aria-pressed={!picks} onClick={()=>{showPicks(false);setFilters(emptyFilters);}}>查询结果 · {rows.length}</button>
      <button aria-pressed={picks} onClick={()=>{showPicks(true);setFilters(emptyFilters);}}>行程备选 · {saved.length}</button>
      <select aria-label="航班排序" value={sort} onChange={e=>setSort(e.target.value)}><option value="price">价格从低到高</option><option value="time">起飞从早到晚</option></select>
      {source.length>0&&<FlightFilters rows={source} filters={filters} change={setFilters}/>}
    </div>
    {error&&<p role="alert">{error}</p>}
    {!picks&&message&&<p role="status">{message}</p>}
    <div className="flight-results">
      {!list.length&&(!message||picks)&&<div className="flight-empty">{source.length?'没有符合筛选条件的航班，请修改筛选。':picks?'点击报价旁的书签，保存到当前行程。':'选择城市和日期，在这里查看直飞报价。'}</div>}
      {list.map(row=>{
        const selected=saved.some(s=>quoteId(s)===quoteId(row));
        const added=p.flights.some(f=>quoteId(f)===quoteId(row));
        return <article key={quoteId(row)}>
          <div className="flight-route">{row.date} · {cities[row.origin]} → {cities[row.destination]} · {carrier(row)} {row.number}</div>
          <div className="flight-times">
            <div><strong>{row.depart}</strong><small>{row.from||cities[row.origin]}</small></div>
            <span>→</span>
            <div><strong>{row.arrive}{row.overnight&&<sup>+1</sup>}</strong><small>{row.to||cities[row.destination]}</small></div>
            <b>¥{row.price}</b>
            <button title={selected?'移除备选':'加入备选'} aria-pressed={selected} aria-label={(selected?'移除备选 ':'加入备选 ')+row.number} onClick={()=>toggle(row)}><Bookmark size={18} fill={selected?'currentColor':'none'}/></button>
          </div>
          <footer><small>{row.source==='page'?'页面读取':'粘贴导入'} · {new Date(row.captured).toLocaleString('zh-CN',{hour12:false})}</small><button className="flight-add" aria-label={(added?'已加入行程 ':'加入行程 ')+row.number} disabled={added} onClick={()=>p.addFlight(row)}>{added?'已加入行程':'＋ 加入行程'}</button></footer>
        </article>;
      })}
    </div>
    {!picks&&<details className="flight-paste" open={!localHelper&&!linked}><summary>粘贴航班信息</summary>
      <textarea aria-label="航班信息" placeholder="从航班号开始复制，包含起降时间与 ¥ 价格。请先核对上方航线和日期。" value={paste} maxLength={50000} onChange={e=>setPaste(e.target.value)}/>
      <button disabled={!valid||!paste.trim()} onClick={()=>{cancel();accept(parseList(paste),'paste');}}>识别报价</button>
    </details>}
    {p.storageError&&<p role="alert">未能保存到本机，请检查浏览器存储空间。</p>}
    <small>加入行程仅记录航班，不会购票。价格和余票以携程为准。</small>
  </dialog>;
}
