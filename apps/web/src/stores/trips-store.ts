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
  if (json.length > 4000000) throw new Error('旅行计划超出本机容量预算，请先下载备份并整理计划。');
  return json;
}
function withCurrentCache(current: TripSnapshot, previous?: TripSnapshot) {
  const valid = validateSnapshot({...current, cache: {...previous?.cache, ...current.cache}})!;
  if (previous && JSON.stringify({...valid.trip, updatedAt: ''}) === JSON.stringify({...previous.trip, updatedAt: ''})) valid.trip.updatedAt = previous.trip.updatedAt;
  valid.statistics = {distance: 0, duration: 0, segments: 0, complete: true};
  for (const day of valid.trip.days) {
    const route = valid.cache[day.id]?.route;
    if (!route) { if (valid.trip.stops.filter(s => s.dayId === day.id).length > 1) valid.statistics.complete = false; continue; }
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
  saveSharedCopy(snapshot: TripSnapshot): boolean;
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
  const save = (plans: TripSnapshot[], activeTripId: string, message: string, open: boolean, backup = useRouteLibrary.getState().backup) => {
    try {
      const selected = plans.find(p => p.trip.tripId === activeTripId);
      if (!selected) throw new Error('旅行计划不存在。');
      const library = useRouteLibrary.getState(), p = usePlacesStore.getState();
      const nextLibrary = {version: 1, favorites: library.favorites, backup: open ? null : backup, editingId: open ? null : library.editingId};
      const values: Record<string, string> = {[TRIPS_KEY]: encodePlans(plans, activeTripId), [LIBRARY_KEY]: JSON.stringify(nextLibrary)};
      if (open || !p.readOnly) {
        values[STORAGE_KEY] = JSON.stringify({version: 3, ...selected.trip, favorites: useFavoritesStore.getState().places.map(f => f.destinationId), ...(open ? {routeViewMode: 'overview'} : {})});
        values['travelmap-route-strategy'] = selected.strategy;
      }
      commitImport(values, () => {
        set({plans, activeTripId, message, error: ''});
        useRouteLibrary.setState({backup: nextLibrary.backup, editingId: nextLibrary.editingId, ...(open ? {viewingId: null, viewingShared: false, message: '', error: ''} : {})});
        if (open) {clearShareUrl();showPlan(selected);}
        else if (!p.readOnly && p.tripId === selected.trip.tripId) usePlacesStore.setState({tripName: selected.trip.tripName});
      });
      return true;
    } catch (e) { set({error: e instanceof Error ? e.message : '旅行计划未保存。', message: ''}); return false; }
  };
  return {plans: [], activeTripId: '', error: '', message: '',
    saveSharedCopy: snapshot => {
      const plan = clone(snapshot);
      plan.trip = {...plan.trip, tripId: `trip-${crypto.randomUUID()}`, tripName: `${plan.trip.tripName.slice(0, 75)} · 副本`, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()};
      return save(upsert(collectPlans(), plan), plan.trip.tripId, '已保存为独立旅行计划，可以自由编辑。', true);
    },
    flush: () => {
      try {
        const plans = collectPlans(), activeTripId = usePlacesStore.getState().readOnly ? get().activeTripId : usePlacesStore.getState().tripId;
        const json = encodePlans(plans, activeTripId);
        if (localStorage.getItem(TRIPS_KEY) !== json) localStorage.setItem(TRIPS_KEY, json);
        const strategy = plans.find(p => p.trip.tripId === activeTripId)?.strategy;
        if (strategy && localStorage.getItem('travelmap-route-strategy') !== strategy) localStorage.setItem('travelmap-route-strategy', strategy);
        set({plans, activeTripId, error: ''}); return true;
      } catch (e) { set({error: e instanceof Error ? `${e.message} 当前行程仍在页面中，请先导出备份。` : '旅行计划未保存，请先导出备份。'}); return false; }
    },
    activate: id => save(collectPlans(), id, '已打开旅行计划', true),
    createPlan: name => {
      name = name.trim(); if (!name || name.length > 80) return false;
      const trip = restoreSaved({tripId: `trip-${crypto.randomUUID()}`, tripName: name, routeViewMode: 'overview'});
      const plan: TripSnapshot = {trip, strategy: 'recommended', cache: {}, snapshotVersion: 1, endDate: '', statistics: {distance: 0, duration: 0, segments: 0, complete: true}};
      return save(upsert(collectPlans(), plan), trip.tripId, '已创建旅行计划', true);
    },
    copyPlan: id => {
      const plans = collectPlans(), original = plans.find(p => p.trip.tripId === id); if (!original) return false;
      const plan = clone(original); plan.trip = {...plan.trip, tripId: `trip-${crypto.randomUUID()}`, tripName: `${plan.trip.tripName.slice(0, 75)} · 副本`, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()};
      return save([...plans, plan], plan.trip.tripId, '已复制为独立旅行计划', true);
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
      if (plans.length <= 1) { set({error: '至少保留一份旅行计划，可以新建计划后再删除。'}); return false; }
      const remaining = plans.filter(p => p.trip.tripId !== id), active = get().activeTripId;
      const backup = useRouteLibrary.getState().backup;
      return save(remaining, id === active ? remaining[0].trip.tripId : active, '旅行计划已删除，收藏仍保留', id === active, backup?.trip.tripId === id ? null : backup);
    },
  };
});

let dispose: (() => void) | undefined;
export function initializeTrips() {
  if (dispose) return dispose;
  try {
    const raw = JSON.parse(localStorage.getItem(TRIPS_KEY) || 'null');
    const plans: TripSnapshot[] = raw?.version === 1 && Array.isArray(raw.plans) ? raw.plans.map(validateSnapshot).filter((p: TripSnapshot | null): p is TripSnapshot => !!p) : [];
    useTripsStore.setState({plans: [...new Map(plans.map(p => [p.trip.tripId, p])).values()], activeTripId: usePlacesStore.getState().tripId});
    const collected = collectPlans(), active = collected.find(p => p.trip.tripId === usePlacesStore.getState().tripId)!;
    useTripsStore.setState({plans: collected}); useTripsStore.getState().flush();
    if (active) useRouteStore.getState().hydrate(active.trip.tripId, active.strategy, active.cache);
  } catch { useTripsStore.setState({error: '旅行计划库暂时无法读取，当前草稿仍保留，请先导出备份。'}); }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const flush = () => { clearTimeout(timer); if (!applyingImport && !usePlacesStore.getState().readOnly) useTripsStore.getState().flush(); };
  const unPlaces = usePlacesStore.subscribe((s, old) => {
    if (applyingImport || s.readOnly) return;
    const keys = ['tripId', 'tripName', 'days', 'stops', 'startDate', 'customPlaces', 'onlinePlaces', 'snapshotPlaces', 'activeDayId', 'routeViewMode', 'region'] as const;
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
