import {ArrowRight,FolderOpen,MapPin,Route,Star,type LucideIcon} from 'lucide-react';
import {emptyFilters,useFavoritesStore} from '../../stores/favorites-store';
import {usePlacesStore} from '../../stores/places-store';
import {useRouteLibrary} from '../../stores/route-library-store';
import {useTripsStore} from '../../stores/trips-store';
import {showSaveGuide} from '../SaveGuide';
import {useDraftStatus} from './JourneyEntry';

export function openDrafts(tripId?:string){
  // A direct link should also work after filtering for a different route.
  useFavoritesStore.getState().setFilters('routes',emptyFilters());
  usePlacesStore.getState().setTab('routes',tripId);
}

function Guide({icon:Icon,title,stats,action,go}:{
  icon:LucideIcon;title:string;stats?:string;action:string;go:(button:HTMLButtonElement)=>void;
}){
  return <div className="planning-guide">
    <div className="guide-mark" aria-hidden="true"><Icon size={21} strokeWidth={1.8}/></div>
    <div><strong>{title}</strong>{stats&&<small>{stats}</small>}</div>
    <button onClick={e=>go(e.currentTarget)}>{action}<ArrowRight size={16}/></button>
  </div>;
}

export function PlanningGuide({section}:{section:'favorites'|'routes'|'plans'}){
  const p=usePlacesStore();
  const library=useRouteLibrary();
  const {plan,dirty,draft}=useDraftStatus();
  const saveDraft=useTripsStore(s=>s.saveDraft);
  const explore=()=>p.setTab('explore');
  if(section==='favorites')return <Guide icon={Star} title="点亮景点星标即可收藏" action="去探索景点" go={explore}/>;
  if(section==='plans'&&library.favorites.length){
    const ready=library.favorites.find(d=>d.snapshot.trip.stops.length);
    return <Guide icon={Route} title={ready?'从草稿中选择路线':'先给草稿添加地点'}
      action="前往草稿" go={()=>openDrafts(draft?.snapshot.trip.stops.length?draft.tripId:ready?.tripId)}/>;
  }
  if(p.readOnly)return <Guide icon={FolderOpen} title="当前为只读预览"
    action="返回原行程" go={()=>{library.returnToDraft();p.setTab('plan');}}/>;
  if(plan)return <Guide icon={FolderOpen} title="在行程菜单中另存为草稿"
    action="查看当前行程" go={()=>p.setTab('plan')}/>;
  if(dirty&&p.stops.length)return <Guide icon={FolderOpen} title={p.tripName}
    stats={p.days.length+' 天 · '+p.stops.length+' 站'} action={section==='plans'?'保存并前往草稿':'保存草稿'}
    go={button=>{
      const from=button.getBoundingClientRect();
      if(saveDraft()){openDrafts(p.tripId);showSaveGuide('route',from);}
    }}/>;
  return <Guide icon={MapPin} title={section==='plans'?'保存草稿后可加入计划':'先为行程添加地点'}
    action="去探索景点" go={explore}/>;
}
