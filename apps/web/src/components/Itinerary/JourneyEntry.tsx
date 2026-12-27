import {ArrowRight,Route} from 'lucide-react';
import {usePlacesStore} from '../../stores/places-store';
import {useTripsStore} from '../../stores/trips-store';
import {useRouteLibrary} from '../../stores/route-library-store';
import {contentKey,hasJourney} from '../../services/route-drafts';
import {useRouteStore} from '../../stores/route-store';
import './drafts.css';
import {TripHistory} from './TripHistory';

export function useDraftStatus(){
  const p=usePlacesStore();
  const strategy=useRouteStore(s=>s.strategy);
  const draft=useRouteLibrary(s=>s.favorites.find(d=>d.tripId===p.tripId));
  const plan=useTripsStore(s=>s.plans.find(t=>t.trip.tripId===p.tripId&&t.sourceFavoriteId));
  const active=!!(draft||plan||hasJourney(p));
  const dirty=active&&!plan&&!p.readOnly&&(!draft||contentKey(p,strategy)!==contentKey(draft.snapshot.trip,draft.snapshot.strategy));
  return {active,dirty,plan,draft};
}

export function JourneyEntry({active:visible}:{active:boolean}){
  const p=usePlacesStore(),library=useRouteLibrary();
  const {active,dirty,draft}=useDraftStatus();
  const current=p.readOnly?library.backup?.trip:p;
  const started=p.readOnly?!!current&&hasJourney(current):active;
  const editing=p.tab==='plan'&&!p.readOnly;
  return <div className="editor-bar" data-editing={editing}>
    <button className="journey-entry" data-save-target="editor" aria-current={editing?'page':undefined}
    onClick={()=>{
      if(p.readOnly)library.returnToDraft();
      p.setTab('plan');
      if(started)usePlacesStore.setState(s=>({
        selectedId:null,focusId:null,temporarySelection:null,viewRevision:s.viewRevision+1
      }));
      document.querySelector('.app .sidebar-body')?.scrollTo(0,0);
      if(!started)requestAnimationFrame(()=>document.querySelector<HTMLInputElement>('.trip-name-row input')?.select());
    }}>
    <Route size={23}/>
    <span><small>我的行程{dirty&&<em>{draft?'草稿待更新':'未存为草稿'}</em>}</small>
      <strong title={started?current?.tripName:undefined}>{started?current?.tripName:'点击开启新旅程'}</strong>
    </span>
    {started&&<b>继续</b>}<ArrowRight size={17}/>
  </button>
  {!p.readOnly&&<TripHistory active={visible}/>}
  </div>;
}
