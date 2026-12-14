import {useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {ChevronRight,Plus,Wallet,Trash2,X} from 'lucide-react';
import {usePlacesStore} from '../../stores/places-store';
import {useRouteStore,type DailyRouteState} from '../../stores/route-store';
import {useFlightPlan,useFlightRoutes} from '../../stores/flight-routes';
import {tripPlaces} from '../../services/trip-catalog';
import {roadPoints,rentalPlan} from '../../services/journey';
import {routeInputKey} from '../../../../../packages/geo-utils/src/route-plan';
import {categories,defaultBudget,estimateBudget,maxPrice,money,normalizeBudget,type Budget,type BudgetRoads,type Estimate,type ExtraCost} from '../../services/budget';
import './budget.css';

export function BudgetButton(){
  const [open,setOpen]=useState(false);
  const p=usePlacesStore();
  if(p.readOnly&&!p.budget)return null;
  return <>
    <button className="flight-entry" onClick={()=>setOpen(true)}><Wallet size={16}/>旅行预算<ChevronRight size={15}/></button>
    {open&&createPortal(<BudgetDialog key={p.tripId} close={()=>setOpen(false)}/>,document.getElementById('root')!)}
  </>;
}

function Summary({result:r,b}:{result:Estimate;b:Budget}){
  let end=0;
  const items=categories.filter(([key])=>r.totals[key]>0);
  const gradient=items.map(([key,,color])=>{
    const start=end;
    end+=100*r.totals[key]/r.total;
    return color+' '+start+'% '+end+'%';
  });
  return <aside className="budget-summary">
    <div className="budget-amounts" aria-live="polite">
      <span>全程预估 · {b.people} 人</span>
      <strong data-testid="budget-total">{money(r.total)}</strong>
      <div>人均 <b data-testid="budget-average">{money(r.average)}</b></div>
      {b.limit>0&&<div className={r.remaining<0?'budget-over':'budget-left'}>
        {r.remaining<0?'超出预算 ': '预算剩余 '}{money(Math.abs(r.remaining))}
      </div>}
    </div>
    <div className="budget-chart" aria-label="费用占比">
      <div className="budget-ring" aria-hidden="true" style={{background:items.length?'conic-gradient('+gradient.join(',')+')':'var(--line)'}}>
        <span>{r.days.length} 天</span>
      </div>
      <div className="budget-legend">
        {items.map(([key,title,color])=><div key={key}><i style={{background:color}}/>{title}
          <span>{Math.round(r.totals[key]*100/r.total)}%</span><b>{money(r.totals[key])}</b></div>)}
        {!items.length&&<small>添加费用后显示占比</small>}
      </div>
    </div>
    <div className="budget-split">
      <div>每人单独费用 <b>{money(r.personal)}</b></div>
      <div>每人分摊 <b>{money(r.average-r.personal)}</b></div>
      <small>共同费用 {money(r.shared)} ÷ {b.people} 人</small>
    </div>
  </aside>;
}

function Field({label,value,onValue,max=maxPrice,min=0,whole=false,placeholder='0'}:{
  label:string;value:number|null;onValue:(v:number|null)=>void;max?:number;min?:number;whole?:boolean;placeholder?:string
}){
  return <label className="budget-field">{label}
    <input type="number" inputMode={whole?'numeric':'decimal'} min={min} max={max} step={whole?1:0.01}
      required={min>0} defaultValue={value===0&&placeholder==='0'?'':value??''} placeholder={placeholder}
      onChange={e=>onValue(e.currentTarget.value===''?null:e.currentTarget.valueAsNumber)}/>
  </label>;
}

function DayCosts({result:r,people}:{result:Estimate;people:number}){
  return <section className="budget-days" aria-label="每日费用">
    {[...r.days,...(r.unmatched.total?[r.unmatched]:[])].map(d=><article key={d.id}>
      <h3>{d.label} <small>{d.date}</small><b>{money(d.total)}</b></h3>
      {d.lines.map((l,i)=><div key={i}><span>{l.name}</span><small>{l.perPerson?money(l.total/people)+' × '+people:'均摊'}</small>{money(l.total)}</div>)}
      {!d.lines.length&&<small>暂无费用</small>}
      {d.missingRoad&&<small>驾车里程不完整</small>}
      {d.missingToll&&<small>部分路段缺少过路费</small>}
    </article>)}
  </section>;
}

function BudgetDialog({close}:{close:()=>void}){
  const dialog=useRef<HTMLDialogElement>(null);
  const p=usePlacesStore(),road=useRouteStore(),transfers=useFlightRoutes(),{links}=useFlightPlan();
  const [draft,setDraft]=useState(p.budget??defaultBudget);
  const [daily,setDaily]=useState(p.readOnly);
  const change=(patch:Partial<Budget>)=>setDraft(prev=>({...prev,...patch}));
  const b=normalizeBudget(draft,p.days,p.stops)!;
  useEffect(()=>{
    const el=dialog.current!;
    el.showModal();
    return ()=>el.close();
  },[]);
  const places=tripPlaces(p),names=new Map(places.map(item=>[item.id,item.name]));
  const rentals=rentalPlan(p.days),stays=p.stops.filter(s=>s.stay);
  const visits=[...new Set(p.stops.filter(s=>s.role==='visit').map(s=>s.placeId))];
  const roads:BudgetRoads=new Map();
  function include(day:string,entry:DailyRouteState|undefined,key:string){
    const route=entry?.status==='ready'&&entry.inputKey===key?entry.route:null;
    roads.set(day,[...(roads.get(day)??[]),route]);
  }
  for(const d of p.days){
    const points=roadPoints(p,places,d.id);
    if(points.length>1)include(d.id,road.dailyRoutes[d.id],routeInputKey(points,road.strategy));
  }
  if(b.includeTransfers)for(const l of links)include(l.dateId,transfers.dailyRoutes[l.dayId],routeInputKey(l.points,road.strategy));
  const r=estimateBudget(p,b,roads,names),days=p.days.length;
  const editExtra=(id:string,patch:Partial<ExtraCost>)=>change({extras:draft.extras.map(e=>e.id===id?{...e,...patch}:e)});
  const addExtra=()=>change({extras:[...draft.extras,{id:crypto.randomUUID(),dayId:p.routeViewMode==='overview'?p.days[0].id:p.activeDayId,name:'',price:0,perPerson:false}]});
  return <dialog ref={dialog} className="budget-dialog" aria-label="旅行预算" onCancel={close}>
    <header><Wallet size={21}/><h2>旅行预算</h2><small>人民币 · {days} 天{p.readOnly?' · 只读':''}</small>
      <button type="button" aria-label="关闭旅行预算" onClick={close}><X size={20}/></button>
    </header>
    <form onSubmit={e=>{e.preventDefault();if(!p.readOnly)p.setBudget(b);close();}}>
      <div className="budget-content">
        <Summary result={r} b={b}/>
        <div className="budget-right">
          <nav aria-label="预算视图">
            <button type="button" aria-pressed={!daily} onClick={()=>setDaily(false)}>费用设置</button>
            <button type="button" aria-pressed={daily} onClick={e=>{if(e.currentTarget.form?.reportValidity())setDaily(true);}}>每日明细</button>
          </nav>
          <div className="budget-scroll" key={daily?'daily':'settings'}>
            {stays.some(s=>!s.stay?.rate)&&<p className="budget-note">有住宿未填房价，尚未计入。</p>}
            {r.missingRoad&&<p className="budget-note">部分道路缺少数据，仅计入已规划路段。</p>}
            {r.missingToll&&<p className="budget-note">部分过路费未知，可在自驾费用中填写当天总额。</p>}
            {r.unmatched.total>0&&<p className="budget-note">有机票未匹配行程日期，已计入全程总额。</p>}
            {r.meters>0&&!b.fuelPrice&&b.fuelRate>0&&<p className="budget-note">尚未填写油价，暂未计入油费。</p>}
            {daily?<DayCosts result={r} people={b.people}/>:<fieldset disabled={p.readOnly}>
              <div className="budget-pair">
                <Field label="出行人数" value={b.people} min={1} max={99} whole onValue={people=>change({people:people??1})}/>
                <Field label="总预算上限" placeholder="不限" value={b.limit||null} onValue={v=>change({limit:v??0})}/>
              </div>
              <div className="budget-auto"><b>机票 · {p.flights.length} 班</b><strong>{money(r.totals.flight)}</strong></div>
              <small>{p.flights.length?'已添加航班的单人报价 × '+b.people+' 人':'在机票比价中加入行程后自动计算'}</small>
              <details open>
                <summary>餐饮与住宿 <b>{money(r.totals.meals+r.totals.room)}</b></summary>
                <div className="budget-pair">
                  <Field label="餐饮 / 人 / 天" value={b.meals} onValue={v=>change({meals:v??0})}/>
                  {stays.length?<small>已安排 {stays.length} 晚 · {money(r.totals.room)}，在「住宿」修改</small>:<>
                  <Field label="住宿 / 晚（全员）" value={b.room} onValue={v=>change({room:v??0})}/>
                  <Field label="住宿晚数" value={b.nights} max={days} placeholder={'自动 · '+(days-1)+' 晚'} whole onValue={nights=>change({nights})}/></>}
                </div>
              </details>
              <details>
                <summary>自驾费用 · {(r.meters/1000).toFixed(1)} km <b>{money(r.totals.rental+r.totals.fuel+r.totals.toll)}</b></summary>
                <div className="budget-pair">
                  {rentals?<small>计租 {rentals.count} 天 · {money(r.totals.rental)}，在「租车」修改</small>:<>
                  <Field label="租车 / 天" value={b.rental} onValue={v=>change({rental:v??0})}/>
                  <Field label="租车天数" value={b.rentalDays} max={days} placeholder={'自动 · '+days+' 天'} whole onValue={rentalDays=>change({rentalDays})}/></>}
                  <Field label="油耗（升 / 百公里）" value={b.fuelRate} max={100} onValue={v=>change({fuelRate:v??0})}/>
                  <Field label="油价（元 / 升）" value={b.fuelPrice} max={100} onValue={v=>change({fuelPrice:v??0})}/>
                </div>
                {links.length>0&&<label className="budget-toggle"><input type="checkbox" checked={b.includeTransfers} onChange={e=>change({includeTransfers:e.target.checked})}/>计入机场接驳里程和过路费</label>}
                <small>过路费按高德估算。手填当天总额可覆盖，清空恢复自动。</small>
                <div className="budget-pair">{r.days.map(d=><Field key={d.id} label={d.label+'过路费'} value={b.tolls[d.id]??null}
                  placeholder={d.missingToll||d.missingRoad?'仅已知 · '+money(d.autoToll):'自动 · '+money(d.autoToll)} onValue={value=>{
                    const tolls={...draft.tolls};
                    if(value===null)delete tolls[d.id];else tolls[d.id]=value;
                    change({tolls});
                  }}/>)}</div>
              </details>
              <details>
                <summary>景点门票 <b>{money(r.totals.ticket)}</b></summary>
                <small>{visits.length?'填写单人票价，每次游览均计入。':'添加游览地点后可填写票价。'}</small>
                <div className="budget-pair">{visits.map(id=><Field key={id} label={names.get(id)??'景点'} value={b.tickets[id]??0}
                  onValue={v=>change({tickets:{...draft.tickets,[id]:v??0}})}/>)}</div>
              </details>
              <details>
                <summary>其他费用 <b>{money(r.totals.extra)}</b></summary>
                {draft.extras.map((e,i)=><div key={e.id} className="budget-extra">
                  <input aria-label="费用名称" placeholder="例如停车费" maxLength={40} value={e.name} onChange={ev=>editExtra(e.id,{name:ev.target.value})}/>
                  <Field label="金额" value={e.price} onValue={v=>editExtra(e.id,{price:v??0})}/>
                  <select aria-label="费用日期" value={e.dayId} onChange={ev=>editExtra(e.id,{dayId:ev.target.value})}>
                    {r.days.map(d=><option key={d.id} value={d.id}>{d.label} {d.date}</option>)}
                  </select>
                  <select aria-label="分摊方式" value={e.perPerson?'person':'group'} onChange={ev=>editExtra(e.id,{perPerson:ev.target.value==='person'})}>
                    <option value="group">全员均摊</option><option value="person">每人一份</option>
                  </select>
                  {!p.readOnly&&<button type="button" aria-label={'删除费用 '+(i+1)} onClick={()=>change({extras:draft.extras.filter(x=>x.id!==e.id)})}><Trash2 size={15}/></button>}
                </div>)}
                {!p.readOnly&&<button type="button" disabled={draft.extras.length>=100} className="budget-add" onClick={addExtra}><Plus size={15}/>添加费用</button>}
              </details>
            </fieldset>}
          </div>
        </div>
      </div>
      <footer><small>已安排的租车和住宿按实际日期估算。</small>
        <button type="button" onClick={close}>{p.readOnly?'关闭':'取消'}</button>
        {!p.readOnly&&<button className="budget-save" type="submit">保存预算</button>}
      </footer>
    </form>
  </dialog>;
}
