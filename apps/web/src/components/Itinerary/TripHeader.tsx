import {useDraftStatus} from './JourneyEntry';
import {openDrafts} from './PlanningGuide';
import {showSaveGuide} from '../SaveGuide';
import {TripManager} from './TripManager';
import {useEffect,useState} from 'react';
import {Check, Save, Share2, Ellipsis, ArrowRight, MapPin} from 'lucide-react';
import {usePlacesStore} from '../../stores/places-store';
import {useRouteLibrary, captureTrip} from '../../stores/route-library-store';
import {useTripsStore} from '../../stores/trips-store';
import {ShareDialog} from './ShareDialog';
import {FlightFinder} from './FlightFinder';
import {FlightItinerary} from './FlightItinerary';
import {BudgetButton} from './TripBudget';
import {JourneyTools} from './JourneyTools';
export function TripHeader(){
  const p=usePlacesStore(),library=useRouteLibrary(),[name,setName]=useState(p.tripName);useEffect(()=>setName(p.tripName),[p.tripName]);
  const [shareOpen,setShareOpen]=useState(false);
  const trips=useTripsStore();
  const {dirty:changed,plan,draft}=useDraftStatus();
  const dirty=changed||!!name.trim()&&name.trim()!==p.tripName;
  const next=!p.readOnly&&!!(plan||draft&&!dirty);
  const [copyName,setCopyName]=useState<string|null>(null);
  const [more,setMore]=useState(false);
  function save(button:HTMLElement,copy?:string){
    const from=button.getBoundingClientRect();
    p.renameTrip(name);
    if(trips.saveDraft(copy)){
      setCopyName(null);setMore(false);
      showSaveGuide(draft&&!copy?'draftUpdate':'route',from);
    }
  }
  return <section className="trip-header" aria-label="旅行计划">
    <TripManager/>
    <div className="trip-name-row"><input aria-label="旅行名称" title={p.readOnly?name:'点击修改旅行名称'} maxLength={80} readOnly={p.readOnly} value={name} onChange={e=>setName(e.target.value)} onBlur={()=>{p.renameTrip(name);setName(usePlacesStore.getState().tripName);}} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}}/>{!p.readOnly&&<button aria-label="更多行程操作" aria-expanded={more} onClick={()=>setMore(!more)}><Ellipsis size={19}/></button>}</div>
    {p.readOnly?<><p>{library.viewingShared?'分享行程':'草稿预览'} · 只读查看</p>
      {library.viewingShared?<button onClick={()=>trips.saveSharedCopy(captureTrip())}>保存为我的行程</button>:
      <button onClick={()=>library.viewingId&&trips.editDraft(library.viewingId)}>继续编辑</button>}</>:
      more&&<div className="draft-more">
        <button onClick={()=>{setCopyName(name.slice(0,74)+' · 副本');setMore(false);}}>另存为新草稿</button>
        <button onClick={()=>{setMore(false);trips.createPlan('新旅程');}}>新建行程</button>
      </div>}
    {copyName!==null&&!p.readOnly&&<form className="draft-prompt" onSubmit={e=>{e.preventDefault();save(e.currentTarget,copyName);}}>
      <input aria-label="新草稿名称" autoFocus maxLength={80} value={copyName} onChange={e=>setCopyName(e.target.value)}/>
      <button disabled={!copyName.trim()}>确认另存为</button><button type="button" onClick={()=>setCopyName(null)}>取消</button>
    </form>}
    <div className="draft-toolbar" data-guided={next}>
      {!p.readOnly&&(plan?<p>{trips.error?'保存失败':'自动保存'}</p>:<button className="save-draft" disabled={!dirty} onClick={e=>save(e.currentTarget)}>
        {draft&&!dirty?<><Check size={16}/>已保存</>:<><Save size={16}/>{draft?'保存修改':'保存草稿'}</>}
      </button>)}
      {next&&(!p.stops.length?<button className="next-step" onClick={()=>p.setTab('explore')}><MapPin size={15}/>添加地点</button>:
        <button className="next-step" onClick={()=>plan?p.setTab('plans',plan.sourceTripId):openDrafts(p.tripId)}>
          {plan?'前往计划':'前往草稿'}<ArrowRight size={15}/></button>)}
      <button className="share-trip-button" aria-label="分享行程" title="分享行程" disabled={!p.stops.length} onClick={()=>setShareOpen(true)}><Share2 size={16}/>{!next&&'分享行程'}</button>
    </div>
    <div className="trip-shortcuts"><FlightFinder/><BudgetButton/></div>
    <JourneyTools/>
    {!!p.flights.length&&<FlightItinerary/>}
    {library.backup&&<button onClick={library.returnToDraft}>返回原行程</button>}
    {library.message&&<p className="library-feedback" aria-live="polite">{library.message}</p>}{library.error&&<p className="route-error" role="alert">{library.error}</p>}
    {shareOpen&&<ShareDialog onClose={()=>setShareOpen(false)}/>}
  </section>;
}
