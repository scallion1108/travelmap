import {plannerStorage,hasPlannerDatabase} from './planner-storage';
import {useFavoritesStore, FAVORITES_KEY, type FavoritePlace} from '../stores/favorites-store';
import {useRouteLibrary, LIBRARY_KEY, captureTrip, validateSnapshot, type FavoriteRoute, type TripSnapshot} from '../stores/route-library-store';
import {usePlacesStore, STORAGE_KEY} from '../stores/places-store';
import {useRouteStore} from '../stores/route-store';
import {commitImport, storageKeys} from './storage-transaction';
import {useTripsStore, collectPlans, encodePlans, TRIPS_KEY, showPlan} from '../stores/trips-store';
import {validateBackup, type TravelBackup, MAX_BACKUP_BYTES} from './backup-format';
import {isEmptyWorkspace,linkLegacy} from './route-drafts';
import {clearShareUrl} from './share-url';

const STRATEGY_KEY = 'travelmap-route-strategy';
export const storageFingerprint = () => JSON.stringify(storageKeys.map(key => plannerStorage.getItem(key)));
export interface ImportOptions {duplicates: 'keep' | 'replace'; restoreWorkspace: boolean}
export function exportBackup(includeRoads=true): TravelBackup {
  const library = useRouteLibrary.getState(), readonly = usePlacesStore.getState().readOnly;
  const plans = collectPlans();
  const draft = readonly && library.backup ? plans.find(p => p.trip.tripId === library.backup!.trip.tripId) ?? library.backup : plans.find(p => p.trip.tripId === usePlacesStore.getState().tripId) ?? captureTrip();
  const allPlans = plans.some(p => p.trip.tripId === draft.trip.tripId) ? plans.map(p => p.trip.tripId === draft.trip.tripId ? draft : p) : [...plans, draft];
  const snapshot=(s:TripSnapshot)=>includeRoads?s:{...s,cache:{}};
  const route=(r:FavoriteRoute)=>({...r,snapshot:snapshot(r.snapshot)});
  return validateBackup({format: 'TravelMapBackup', version: 2, plans: allPlans.map(snapshot), activeTripId: draft.trip.tripId, exportedAt: new Date().toISOString(),
    workspace: {draft:snapshot(draft), returnTrip: readonly || !library.backup ? null : snapshot(library.backup), editingRouteId: readonly ? null : library.editingId},
    favoritePlaces: useFavoritesStore.getState().places, favoriteRoutes: library.favorites.map(route), bookmarks:library.bookmarks.map(route)}).data;
}

export function backupJson() {
  const json = JSON.stringify(exportBackup());
  if (new Blob([json]).size > MAX_BACKUP_BYTES) throw new Error('备份超过 64 MB，请先整理不需要的收藏后重试。');
  return json;
}

function merge<T extends {id: string}>(existing: T[], incoming: T[], key: (x: T) => string, replace: boolean) {
  const records = [...existing]; let added = 0, duplicates = 0;
  for (const item of incoming) {
    const index = records.findIndex(x => key(x) === key(item));
    if (index >= 0) { duplicates++; if (replace) records[index] = {...item, id: records[index].id}; }
    else { records.push({...item, id: records.some(x => x.id === item.id) ? crypto.randomUUID() : item.id}); added++; }
  }
  return {records, added, duplicates};
}
export function previewImport(data: TravelBackup, options: ImportOptions) {
  const places = merge<FavoritePlace>(useFavoritesStore.getState().places, data.favoritePlaces, f => f.destinationId, options.duplicates === 'replace');
  const routes = merge<FavoriteRoute>(useRouteLibrary.getState().favorites, data.favoriteRoutes, f => f.tripId, options.duplicates === 'replace');
  const bookmarks = merge(useRouteLibrary.getState().bookmarks,data.bookmarks??[],b=>b.tripId,options.duplicates==='replace');
  const local = collectPlans().filter(p => !(options.restoreWorkspace && p.trip.tripId.startsWith('initial-') &&
    isEmptyWorkspace(p.trip) && p.strategy==='recommended' && !p.sourceFavoriteId &&
    !useRouteLibrary.getState().favorites.some(d=>d.tripId===p.trip.tripId)));
  const incoming = options.restoreWorkspace ? data.plans.map(p => linkLegacy(p,data.favoriteRoutes)) : [];
  // A draft can have been promoted separately after a restore. Keep the local
  // plan ID (and its albums) only when both sides identify a single match.
  const ids = new Map<string,string>();
  const records = incoming.map(snapshot => {
    const {sourceTripId,sourceFavoriteId,trip} = snapshot;
    const matches = local.filter(p => p.sourceFavoriteId && p.sourceTripId === sourceTripId);
    const match = matches[0];
    if (sourceTripId && sourceFavoriteId && matches.length === 1 &&
        (sourceTripId !== 'trip-local' || match.sourceFavoriteId === sourceFavoriteId) &&
        incoming.filter(p => p.sourceTripId === sourceTripId).length === 1 &&
        !local.some(p => p.trip.tripId === trip.tripId) &&
        !incoming.some(p => p.trip.tripId === match.trip.tripId)) {
      const id = match.trip.tripId;
      ids.set(trip.tripId,id);
      return {id,snapshot:{...snapshot,trip:{...trip,tripId:id}}};
    }
    return {id:trip.tripId,snapshot};
  });
  const plans = merge(local.map(p => ({id: p.trip.tripId, snapshot: p})), records, p => p.id, options.duplicates === 'replace');
  const restoredId = ids.get(data.activeTripId) ?? data.activeTripId;
  const returnId = data.workspace.returnTrip?.trip.tripId;
  encodePlans(plans.records.map(p => p.snapshot), restoredId);
  if (routes.records.length > 30) throw new Error('合并后超过 30 条路线草稿，请先整理现有草稿；没有记录被删除。');
  return {places, routes, bookmarks, plans, restoredId, restoredReturnId:returnId && (ids.get(returnId) ?? returnId)};
}

// An exact restore also propagates deletions. Keep the original merge behaviour
// for file imports and reuse only caches that still match the new trip inputs.
function cloudRecords(data:TravelBackup){
  const local=new Map(collectPlans().map(s=>[s.trip.tripId,s]));
  function cached(s:TripSnapshot,prev?:TripSnapshot){
    if(!prev || prev.strategy!==s.strategy)return s;
    return {...s,cache:validateSnapshot({...s,cache:prev.cache})?.cache??{}};
  }
  const library=useRouteLibrary.getState();
  function routes(items:FavoriteRoute[],prev:FavoriteRoute[]){
    return items.map(r=>({...r,snapshot:cached(r.snapshot,prev.find(p=>p.id===r.id)?.snapshot)}));
  }
  return {
    places:{records:data.favoritePlaces},routes:{records:routes(data.favoriteRoutes,library.favorites)},
    bookmarks:{records:routes(data.bookmarks??[],library.bookmarks)},
    plans:{records:data.plans.map(s=>({snapshot:cached(s,local.get(s.trip.tripId))}))},
    restoredId:data.activeTripId,restoredReturnId:data.workspace.returnTrip?.trip.tripId
  };
}

export function importBackup(raw: TravelBackup, options: ImportOptions, expectedStorage: string, exact=false) {
  if (storageFingerprint() !== expectedStorage) throw new Error('本机数据在预览后发生了变化，请重新选择文件并核对导入预览。');
  const data = validateBackup(raw).data, {places, routes, bookmarks, plans, restoredId, restoredReturnId} = exact?cloudRecords(data):previewImport(data, options);
  const library = useRouteLibrary.getState(), p = usePlacesStore.getState();
  const editing = data.favoriteRoutes.find(f => f.id === data.workspace.editingRouteId);
  const editingId = options.restoreWorkspace && editing ? routes.records.find(f => f.tripId === editing.tripId)?.id ?? null : null;
  const planRecords = plans.records.map(p => p.snapshot);
  const nextLibrary = {version: 1, favorites: routes.records, bookmarks:bookmarks.records,
    backup: options.restoreWorkspace ? planRecords.find(p => p.trip.tripId === restoredReturnId) ?? null : library.backup,
    editingId: options.restoreWorkspace ? editingId : library.editingId};
  const libraryJson = JSON.stringify(nextLibrary);
  if (!hasPlannerDatabase() && libraryJson.length > 4000000) throw new Error('合并后的路线草稿超过本机容量预算，请先整理草稿。');
  const values: Record<string, string> = {
    [FAVORITES_KEY]: JSON.stringify({version: 1, places: places.records}), [LIBRARY_KEY]: libraryJson,
  };
  const favorites = places.records.map(f => f.destinationId), draft = planRecords.find(p => p.trip.tripId === restoredId)!;
  const activeTripId = options.restoreWorkspace ? restoredId : (useTripsStore.getState().activeTripId || p.tripId);
  values[TRIPS_KEY] = encodePlans(planRecords, activeTripId);
  // Keep the compatibility mirror in the persisted draft without writing a read-only view into it.
  if (options.restoreWorkspace) {
    values[STORAGE_KEY] = JSON.stringify({version: 3, ...draft.trip, favorites, routeViewMode: 'overview'});
    values[STRATEGY_KEY] = draft.strategy;
  } else {
    const saved = plannerStorage.getItem(STORAGE_KEY);
    const working = planRecords.find(plan => plan.trip.tripId === p.tripId);
    if (!p.readOnly && working) values[STORAGE_KEY] = JSON.stringify({version: 3, ...working.trip, favorites});
    else if (saved) values[STORAGE_KEY] = JSON.stringify({...JSON.parse(saved), favorites});
  }
  commitImport(values, () => {
    useFavoritesStore.setState({places: places.records, message: '已导入备份', error: ''});
    useRouteLibrary.setState({favorites: routes.records, bookmarks:bookmarks.records, backup: nextLibrary.backup, editingId: nextLibrary.editingId,
      sharedPreview: options.restoreWorkspace ? null : library.sharedPreview, viewingId: options.restoreWorkspace ? null : library.viewingId, viewingShared: options.restoreWorkspace ? false : library.viewingShared, message: exact?'':'备份已恢复，现有其他收藏仍保留。', error: ''});
    useTripsStore.setState({plans: planRecords, activeTripId, error: '', message: exact?'':'旅行计划已恢复'});
    if (options.restoreWorkspace) {
      clearShareUrl();
      showPlan(draft);
      if(exact)usePlacesStore.setState({tab:p.tab});
    }
  });
}
