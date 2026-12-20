import {plannerStorage,hasPlannerDatabase} from '../services/planner-storage';
import {routeStops} from '../services/journey';
import {belongsTo,isEmptyWorkspace,linkLegacy,revisionOf} from '../services/route-drafts';
import type {FavoriteRoute} from './route-library-store';
import {create} from 'zustand';
import {usePlacesStore, restoreSaved, STORAGE_KEY} from './places-store';
import {useFavoritesStore} from './favorites-store';
import {useRouteStore} from './route-store';
import {useRouteLibrary, captureTrip, validateSnapshot, registerTripCopyGuard, LIBRARY_KEY, type TripSnapshot} from './route-library-store';
import {applyingImport, commitImport} from '../services/storage-transaction';
import {clearShareUrl} from '../services/share-url';

export const TRIPS_KEY = 'travelmap-trips-v1';
export const MAX_PLANS = 30;
const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value));
const upsert = (plans: TripSnapshot[], plan: TripSnapshot) => plans.some(p => p.trip.tripId === plan.trip.tripId)
  ? plans.map(p => p.trip.tripId === plan.trip.tripId ? plan : p) : [...plans, plan];
export function encodePlans(plans: TripSnapshot[], activeTripId: string) {
  if (plans.length > MAX_PLANS) throw new Error('最多保留 30 份旅行计划，请先备份并整理已有计划。');
  const json = JSON.stringify({version: 1, activeTripId, plans});
  if (!hasPlannerDatabase() && json.length > 4000000) throw new Error('旅行计划超出本机容量预算，请先下载备份并整理计划。');
  return json;
}
function withCurrentCache(current: TripSnapshot, previous?: TripSnapshot) {
  const valid = validateSnapshot({...current, cache: {...previous?.cache, ...current.cache}})!;
  // Only explicit promotion from a saved draft creates a plan. Normal edits keep its provenance.
  if(previous?.sharedOrigin)valid.sharedOrigin=previous.sharedOrigin;
  if(previous?.sourceFavoriteId){
    valid.sourceFavoriteId=previous.sourceFavoriteId;
    valid.sourceTripId=previous.sourceTripId;
    valid.sourceRevision=previous.sourceRevision;
  }
  if (previous && JSON.stringify({...valid.trip, updatedAt: ''}) === JSON.stringify({...previous.trip, updatedAt: ''})) valid.trip.updatedAt = previous.trip.updatedAt;
  valid.statistics = {distance: 0, duration: 0, segments: 0, complete: true};
  for (const day of valid.trip.days) {
    const route = valid.cache[day.id]?.route;
    if (!route) { if (routeStops(valid.trip,day.id).length > 1) valid.statistics.complete = false; continue; }
    valid.statistics.complete &&= route.complete;
    for (const segment of route.segments) if (segment.status === 'ready') {
      valid.statistics.distance += segment.distanceMeters!; valid.statistics.duration += segment.durationSeconds!; valid.statistics.segments++;
    }
  }
  return valid;
}

interface TripsState {
  plans: TripSnapshot[]; activeTripId: string; error: string; message: string;
  activate(id: string): boolean; createPlan(name: string): boolean; copyPlan(id: string): boolean;
  rename(id: string, name: string): boolean; remove(id: string): boolean; flush(): boolean;
  saveSharedCopy(snapshot: TripSnapshot,another?:boolean): boolean;
  addFavorite(id:string):boolean;
  updatePlan(draftId:string,planId:string):boolean;
  editDraft(id:string):boolean;
  saveDraft(copyName?:string,fromDraftId?:string):boolean;
  renameDraft(id:string,name:string):boolean;
}
export function collectPlans(): TripSnapshot[] {
  let plans = useTripsStore.getState().plans;
  const p = usePlacesStore.getState(), backup = useRouteLibrary.getState().backup;
  if (backup && !plans.some(s => s.trip.tripId === backup.trip.tripId)) plans = upsert(plans, clone(backup));
  if (!p.readOnly) {
    const current = captureTrip();
    plans = upsert(plans, withCurrentCache(current, plans.find(s => s.trip.tripId === current.trip.tripId)));
  }
  return plans;
}

export function showPlan(plan: TripSnapshot) {
  const p = usePlacesStore.getState(); p.cancelSelection();
  useRouteStore.getState().hydrate(plan.trip.tripId, plan.strategy, clone(plan.cache));
  usePlacesStore.setState({...clone(plan.trip), favorites: useFavoritesStore.getState().places.map(f => f.destinationId),
    readOnly: false, routeViewMode: 'overview', viewRevision: p.viewRevision + 1, tab: 'plan', category: 'all',
    selectedId: null, focusId: null, nearbyPoint: null, temporarySelection: null, storageError: false});
}

export const useTripsStore = create<TripsState>((set, get) => {
  const save = (plans: TripSnapshot[], activeTripId: string, message: string, open: boolean, backup = useRouteLibrary.getState().backup, drafts?:FavoriteRoute[]) => {
    try {
      const selected = plans.find(p => p.trip.tripId === activeTripId);
      if (!selected) throw new Error('旅行计划不存在。');
      const library = useRouteLibrary.getState(), p = usePlacesStore.getState();
      const nextLibrary = {version: 1, bookmarks:library.bookmarks, favorites: drafts??library.favorites, backup: open ? null : backup, editingId: open ? null : library.editingId};
      if(nextLibrary.favorites.length>30||(!hasPlannerDatabase()&&JSON.stringify(nextLibrary).length>4000000))throw new Error('草稿空间不足，请备份并整理草稿后重试。');
      const values: Record<string, string> = {[TRIPS_KEY]: encodePlans(plans, activeTripId), [LIBRARY_KEY]: JSON.stringify(nextLibrary)};
      if (open || !p.readOnly) {
        values[STORAGE_KEY] = JSON.stringify({version: 3, ...selected.trip, favorites: useFavoritesStore.getState().places.map(f => f.destinationId), ...(open ? {routeViewMode: 'overview'} : {})});
        values['travelmap-route-strategy'] = selected.strategy;
      }
      commitImport(values, () => {
        set({plans, activeTripId, message, error: ''});
        useRouteLibrary.setState({favorites:nextLibrary.favorites,backup: nextLibrary.backup, editingId: nextLibrary.editingId, message:'',error:'', ...(open ? {viewingId: null, sharedPreview:null, viewingShared: false} : {})});
        if (open) {clearShareUrl();showPlan(selected);}
        else if (!p.readOnly && p.tripId === selected.trip.tripId) usePlacesStore.setState({tripName: selected.trip.tripName});
      });
      return true;
    } catch (e) { set({error: e instanceof Error ? e.message.replace('导入未保存','修改未保存') : '旅行计划未保存。', message: ''}); return false; }
  };
  function promote(id:string,replace?:string){
    const draft=useRouteLibrary.getState().favorites.find(f=>f.id===id);
    if(!draft?.snapshot.trip.stops.length){set({error:'请先保存包含地点的草稿。'});return false;}
    const plans=collectPlans();
    const linked=plans.find(plan=>belongsTo(plan,draft));
    if(linked&&!replace)return true;
    const prior=plans.find(plan=>plan.trip.tripId===replace);
    if(replace&&(!prior?.sourceFavoriteId||(linked&&linked!==prior)||prior.sourceTripId&&prior.sourceTripId!==draft.tripId)){
      set({error:'计划关联已变化，请重新打开草稿。'});return false;
    }
    const plan=clone(draft.snapshot),now=new Date().toISOString();
    delete plan.sharedOrigin;
    plan.sourceFavoriteId=id;plan.sourceTripId=draft.tripId;plan.sourceRevision=revisionOf(draft);
    plan.trip={...plan.trip,tripName:draft.favoriteName,tripId:prior?.trip.tripId??'trip-'+crypto.randomUUID(),
      createdAt:prior?.trip.createdAt??now,updatedAt:now};
    const active=get().activeTripId;
    return save(upsert(plans,plan),active,prior?'已更新旅行计划':'已加入旅行计划',active===replace,
      useRouteLibrary.getState().backup?.trip.tripId===replace&&prior?plan:useRouteLibrary.getState().backup);
  }
  return {plans: [], activeTripId: '', error: '', message: '',
    addFavorite:id=>promote(id),
    updatePlan:promote,
    saveDraft:(copyName,fromDraftId)=>{
      const p=usePlacesStore.getState(),drafts=useRouteLibrary.getState().favorites;
      if((p.readOnly&&!fromDraftId)||(fromDraftId&&!copyName)||copyName!==undefined&&!copyName.trim())return false;
      const plans=collectPlans();
      const working=fromDraftId?drafts.find(d=>d.id===fromDraftId)?.snapshot:plans.find(t=>t.trip.tripId===p.tripId);
      if(!working||(!copyName&&working.sourceFavoriteId))return false;
      const snapshot=clone(working),now=new Date().toISOString();
      if(copyName){
        delete snapshot.sharedOrigin;delete snapshot.sourceFavoriteId;delete snapshot.sourceTripId;delete snapshot.sourceRevision;
        snapshot.trip={...snapshot.trip,tripName:copyName.trim().slice(0,80),tripId:'trip-'+crypto.randomUUID(),createdAt:now};
      }
      snapshot.trip.updatedAt=now;
      const {tripId,tripName}=snapshot.trip;
      const old=drafts.find(d=>d.tripId===tripId);
      const next={id:old?.id??crypto.randomUUID(),tripId,favoriteName:tripName,favoritedAt:now,snapshot};
      return save(copyName?[...plans,snapshot]:plans,tripId,'已保存草稿',!!copyName,undefined,
        [...drafts.filter(d=>d.tripId!==tripId),next]);
    },
    editDraft:id=>{
      const draft=useRouteLibrary.getState().favorites.find(d=>d.id===id);
      if(!draft)return false;
      const plans=collectPlans();
      if(!plans.some(p=>p.trip.tripId===draft.tripId))plans.push(clone(draft.snapshot));
      return save(plans,draft.tripId,'已打开草稿',true);
    },
    renameDraft:(id,name)=>{
      const library=useRouteLibrary.getState(),draft=library.favorites.find(d=>d.id===id);
      name=name.trim();if(!draft||!name||name.length>80)return false;
      const now=new Date().toISOString();
      const rename=(s:TripSnapshot)=>s.trip.tripId===draft.tripId?{...s,trip:{...s.trip,tripName:name,updatedAt:now}}:s;
      return save(collectPlans().map(rename),get().activeTripId,'已重命名草稿',false,library.backup?rename(library.backup):null,
        library.favorites.map(d=>d.id===id?{...d,favoriteName:name,favoritedAt:now,snapshot:rename(d.snapshot)}:d));
    },
    saveSharedCopy: (snapshot,another=false) => {
      const drafts=useRouteLibrary.getState().favorites;
      const origin=snapshot.trip.tripId;
      const existing=drafts.find(d=>d.snapshot.sharedOrigin===origin);
      if(existing&&!another)return get().editDraft(existing.id);
      const plan = clone(snapshot);
      plan.sharedOrigin=origin;
      delete plan.sourceFavoriteId;delete plan.sourceTripId;delete plan.sourceRevision;
      plan.trip = {...plan.trip, tripId: `trip-${crypto.randomUUID()}`, tripName: `${plan.trip.tripName.slice(0, 75)} · 副本`, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()};
      const draft={id:crypto.randomUUID(),tripId:plan.trip.tripId,favoriteName:plan.trip.tripName,favoritedAt:plan.trip.updatedAt,snapshot:clone(plan)};
      return save(upsert(collectPlans(),plan),plan.trip.tripId,'已存为独立草稿',true,null,[draft,...drafts]);
    },
    flush: () => {
      try {
        const plans = collectPlans(), activeTripId = usePlacesStore.getState().readOnly ? get().activeTripId : usePlacesStore.getState().tripId;
        const json = encodePlans(plans, activeTripId);
        if (plannerStorage.getItem(TRIPS_KEY) !== json) plannerStorage.setItem(TRIPS_KEY, json);
        const strategy = plans.find(p => p.trip.tripId === activeTripId)?.strategy;
        if (strategy && plannerStorage.getItem('travelmap-route-strategy') !== strategy) plannerStorage.setItem('travelmap-route-strategy', strategy);
        set({plans, activeTripId, error: ''}); return true;
      } catch (e) { set({error: e instanceof Error ? `${e.message} 当前行程仍在页面中，请先导出备份。` : '旅行计划未保存，请先导出备份。'}); return false; }
    },
    activate: id => save(collectPlans(), id, '已打开旅行计划', true),
    createPlan: name => {
      name = name.trim(); if (!name || name.length > 80) return false;
      const trip = restoreSaved({tripId: `trip-${crypto.randomUUID()}`, tripName: name, routeViewMode: 'overview'});
      const plan: TripSnapshot = {trip, strategy: 'recommended', cache: {}, snapshotVersion: 1, endDate: '', statistics: {distance: 0, duration: 0, segments: 0, complete: true}};
      return save(upsert(collectPlans(), plan), trip.tripId, '已新建行程', true);
    },
    copyPlan: id => {
      const plans = collectPlans(), original = plans.find(p => p.trip.tripId === id); if (!original) return false;
      const plan = clone(original); plan.trip = {...plan.trip, tripId: `trip-${crypto.randomUUID()}`, tripName: `${plan.trip.tripName.slice(0, 75)} · 副本`, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()};
      delete plan.sourceFavoriteId;delete plan.sourceTripId;delete plan.sourceRevision;
      delete plan.sharedOrigin;
      return save([...plans, plan], plan.trip.tripId, '已复制为独立行程', true);
    },
    rename: (id, name) => {
      name = name.trim(); if (!name || name.length > 80) return false;
      const plans = collectPlans(); if (!plans.some(p => p.trip.tripId === id)) return false;
      const rename = (p: TripSnapshot) => p.trip.tripId === id ? {...p, trip: {...p.trip, tripName: name, updatedAt: new Date().toISOString()}} : p;
      const backup = useRouteLibrary.getState().backup;
      return save(plans.map(rename), get().activeTripId, '旅行计划已重命名', false, backup ? rename(backup) : null);
    },
    remove: id => {
      const plans = collectPlans(); if (!plans.some(p => p.trip.tripId === id)) return false;
      if (plans.length <= 1) {
        if(!plans[0].sourceFavoriteId){set({error:'至少保留一个行程工作区。'});return false;}
        const trip=restoreSaved({tripId:'initial-'+crypto.randomUUID()});
        return save([{trip,strategy:'recommended',cache:{},snapshotVersion:1,endDate:'',statistics:{distance:0,duration:0,segments:0,complete:true}}],trip.tripId,'已删除计划',true);
      }
      const remaining = plans.filter(p => p.trip.tripId !== id), active = get().activeTripId;
      const backup = useRouteLibrary.getState().backup;
      return save(remaining, id === active ? remaining[0].trip.tripId : active, '已删除，草稿和相册仍保留', id === active, backup?.trip.tripId === id ? null : backup);
    },
  };
});

let dispose: (() => void) | undefined;
export function initializeTrips() {
  if (dispose) return dispose;
  try {
    const raw = JSON.parse(plannerStorage.getItem(TRIPS_KEY) || 'null');
    const plans: TripSnapshot[] = raw?.version === 1 && Array.isArray(raw.plans) ? raw.plans.map(validateSnapshot).filter((p: TripSnapshot | null): p is TripSnapshot => !!p) : [];
    const drafts=useRouteLibrary.getState().favorites;
    // Only the unused default workspace gets a new ID. Previously every
    // browser called its first trip "trip-local", colliding on backup import.
    const p=usePlacesStore.getState();
    if(p.tripId==='trip-local' && isEmptyWorkspace(p) && !drafts.some(d=>d.tripId===p.tripId) &&
      !plans.some(t=>t.sourceTripId===p.tripId||t.trip.tripId===p.tripId&&(t.sourceFavoriteId||!isEmptyWorkspace(t.trip)))){
      const tripId='initial-'+crypto.randomUUID();
      for(const t of plans)if(t.trip.tripId===p.tripId)t.trip.tripId=tripId;
      usePlacesStore.setState({tripId});
    }
    useTripsStore.setState({plans: [...new Map(plans.map(p => [p.trip.tripId, linkLegacy(p,drafts)])).values()], activeTripId: usePlacesStore.getState().tripId});
    const collected = collectPlans(), active = collected.find(p => p.trip.tripId === usePlacesStore.getState().tripId)!;
    useTripsStore.setState({plans: collected}); useTripsStore.getState().flush();
    if (active) useRouteStore.getState().hydrate(active.trip.tripId, active.strategy, active.cache);
  } catch { useTripsStore.setState({error: '旅行计划库暂时无法读取，当前草稿仍保留，请先导出备份。'}); }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const flush = () => { clearTimeout(timer); if (!applyingImport && !usePlacesStore.getState().readOnly) useTripsStore.getState().flush(); };
  const unPlaces = usePlacesStore.subscribe((s, old) => {
    if (applyingImport || s.readOnly) return;
    const keys = ['budget', 'flights', 'tripId', 'tripName', 'days', 'stops', 'startDate', 'customPlaces', 'onlinePlaces', 'snapshotPlaces', 'activeDayId', 'routeViewMode', 'region'] as const;
    if (old.readOnly !== s.readOnly || keys.some(k => s[k] !== old[k])) flush();
  });
  const unRoutes = useRouteStore.subscribe((s, old) => {
    if (applyingImport || usePlacesStore.getState().readOnly) return;
    // hydrate runs before the destination plan is applied. Never save that transitional
    // routing state into the plan being left, including same-ID favorite snapshots.
    if (s.hydrationRevision !== old.hydrationRevision || s.tripId !== usePlacesStore.getState().tripId) return;
    if (s.strategy !== old.strategy) { flush(); return; }
    if (s.dailyRoutes !== old.dailyRoutes) { clearTimeout(timer); timer = setTimeout(flush, 250); }
  });
  const unGuard = registerTripCopyGuard(snapshot => {
    try { encodePlans(upsert(collectPlans(), snapshot), snapshot.trip.tripId); return null; }
    catch (e) { return e instanceof Error ? e.message : '无法创建旅行副本。'; }
  });
  if (typeof window !== 'undefined') window.addEventListener('pagehide', flush);
  dispose = () => { clearTimeout(timer); unPlaces(); unRoutes(); unGuard(); if (typeof window !== 'undefined') window.removeEventListener('pagehide', flush); dispose = undefined; };
  return dispose;
}
