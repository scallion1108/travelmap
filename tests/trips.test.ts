import {beforeEach, afterEach, it, expect, vi} from 'vitest';
import {useTripsStore, initializeTrips, collectPlans, TRIPS_KEY} from '../apps/web/src/stores/trips-store';
import {usePlacesStore, restoreSaved, STORAGE_KEY} from '../apps/web/src/stores/places-store';
import {useRouteStore} from '../apps/web/src/stores/route-store';
import {useFavoritesStore} from '../apps/web/src/stores/favorites-store';
import {useRouteLibrary, captureTrip, LIBRARY_KEY} from '../apps/web/src/stores/route-library-store';
import {exportBackup, importBackup, storageFingerprint} from '../apps/web/src/services/travel-backup';
import {validateBackup} from '../apps/web/src/services/backup-format';
import {IMPORT_JOURNAL_KEY} from '../apps/web/src/services/storage-transaction';
import {seedPlaces} from '../apps/web/src/services/places';
import {planAlbum} from '../apps/web/src/memories/plan';
import {readAlbum} from '../apps/web/src/memories/model';

let stop: (() => void) | undefined;
beforeEach(() => {
  const data = new Map<string, string>();
  vi.stubGlobal('localStorage', {getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => data.set(k, v), removeItem: (k: string) => data.delete(k)});
  useTripsStore.setState({plans: [], activeTripId: '', error: '', message: ''});
  useFavoritesStore.setState({places: [], message: '', error: ''});
  useRouteLibrary.setState({favorites: [], backup: null, viewingId: null, editingId: null, error: '', message: ''});
  usePlacesStore.setState({...restoreSaved({tripId: 'trip-a', tripName: '云南自驾', stops: [{placeId: seedPlaces[0].id, role: 'visit'}]}), readOnly: false, storageError: false});
  useRouteStore.getState().hydrate('trip-a', 'recommended', {});
  stop = initializeTrips();
});
afterEach(() => {stop?.(); stop = undefined; vi.unstubAllGlobals();});

it('requires promotion, keeps a separate plan across edits and backup, and rejects raw drafts and favorites',()=>{
  const trips=useTripsStore.getState(),library=useRouteLibrary.getState();
  expect(trips.addFavorite('unknown')).toBe(false);
  expect(()=>planAlbum(trips.plans[0],'草稿',[])).toThrow(/草稿/);
  library.toggleFavorite();
  const f=useRouteLibrary.getState().favorites[0];
  expect(()=>planAlbum(f.snapshot,'收藏',[])).toThrow(/草稿/);
  expect(trips.addFavorite(f.id)).toBe(true);
  expect(trips.addFavorite(f.id)).toBe(true);
  const plans=useTripsStore.getState().plans;
  expect(plans).toHaveLength(2);
  const id=plans[1].trip.tripId;
  expect(id).not.toBe(f.tripId);
  expect(trips.activate(id)).toBe(true);
  library.remove(f.id);
  usePlacesStore.getState().addDay();
  usePlacesStore.getState().addStop(seedPlaces[1].id);
  const stored=validateBackup(exportBackup()).data.plans.find(plan=>plan.trip.tripId===id)!;
  expect(stored.sourceFavoriteId).toBe(f.id);
  const album=planAlbum(stored,'两日',[]);
  expect(album.route?.stops.map(s=>s.day)).toEqual([1,2]);
  expect(planAlbum(stored,'两日',[album])).toBe(album);
  expect(()=>readAlbum({...album,route:{...album.route!,roads:[[[999,0],[0,0]]]}})).toThrow(/路线/);
  expect(trips.copyPlan(id)).toBe(true);
  expect(useTripsStore.getState().plans.filter(p=>p.sourceFavoriteId)).toHaveLength(1);
});

it('migrates the original draft once and restores independent names, days, destinations and strategy on switches', () => {
  const trips = useTripsStore.getState(); expect(trips.plans).toHaveLength(1);
  usePlacesStore.getState().setStartDate('2026-12-20'); usePlacesStore.getState().addDay(); usePlacesStore.getState().addStop(seedPlaces[1].id);
  useRouteStore.getState().setStrategy('avoid-highway');
  expect(trips.createPlan('川西环线')).toBe(true); const secondId = usePlacesStore.getState().tripId;
  expect(secondId).not.toBe('trip-a'); expect(usePlacesStore.getState().stops).toHaveLength(0);
  usePlacesStore.getState().addStop(seedPlaces[2].id);
  expect(trips.activate('trip-a')).toBe(true);
  expect(usePlacesStore.getState()).toMatchObject({tripName: '云南自驾', startDate: '2026-12-20', routeViewMode: 'overview'});
  expect(usePlacesStore.getState().days).toHaveLength(2); expect(usePlacesStore.getState().stops).toHaveLength(2); expect(useRouteStore.getState().strategy).toBe('avoid-highway');
  trips.activate(secondId); expect(usePlacesStore.getState().stops.map(s => s.placeId)).toEqual([seedPlaces[2].id]); expect(useRouteStore.getState().strategy).toBe('recommended');
  expect(JSON.parse(localStorage.getItem(TRIPS_KEY)!).plans).toHaveLength(2);
  stop?.(); stop = initializeTrips(); expect(useTripsStore.getState().plans).toHaveLength(2); expect(useTripsStore.getState().activeTripId).toBe(secondId);
});
it('copies without sharing mutable custom-place data, keeps place IDs stable and renames without changing trip IDs', () => {
  usePlacesStore.getState().addCustom('停车点', {longitude: 100, latitude: 27, coordinateSystem: 'WGS84'}, 'visit');
  const placeId = usePlacesStore.getState().customPlaces[0].id;
  useTripsStore.getState().copyPlan('trip-a'); const copiedId = usePlacesStore.getState().tripId;
  usePlacesStore.getState().renameCustom(placeId, '副本中的停车点'); usePlacesStore.getState().removeStop(seedPlaces[0].id);
  useTripsStore.getState().rename(copiedId, '另一次旅行'); expect(usePlacesStore.getState().tripId).toBe(copiedId);
  useTripsStore.getState().activate('trip-a'); expect(usePlacesStore.getState().customPlaces[0]).toMatchObject({id: placeId, name: '停车点'}); expect(usePlacesStore.getState().stops).toHaveLength(2);
  useTripsStore.getState().activate(copiedId); expect(usePlacesStore.getState().tripName).toBe('另一次旅行'); expect(usePlacesStore.getState().stops).toHaveLength(1);
});
it('keeps favorite copies as independent plans after returning to the original and does not adopt read-only views', () => {
  useRouteLibrary.getState().toggleFavorite(); const favorite = useRouteLibrary.getState().favorites[0], frozen = JSON.stringify(favorite.snapshot);
  useRouteStore.getState().setStrategy('avoid-highway');
  useRouteLibrary.getState().open(favorite.id); expect(useTripsStore.getState().plans).toHaveLength(1); expect(useTripsStore.getState().plans[0].strategy).toBe('avoid-highway');
  useRouteLibrary.getState().editCopy(); const copiedId = usePlacesStore.getState().tripId;
  usePlacesStore.getState().renameTrip('收藏编辑副本'); usePlacesStore.getState().removeStop(seedPlaces[0].id); useRouteStore.getState().setStrategy('highway');
  useRouteLibrary.getState().returnToDraft(); expect(usePlacesStore.getState().tripId).toBe('trip-a'); expect(useTripsStore.getState().plans).toHaveLength(2); expect(localStorage.getItem('travelmap-route-strategy')).toBe('avoid-highway');
  useTripsStore.getState().activate(copiedId); expect(useRouteStore.getState().strategy).toBe('highway'); expect(usePlacesStore.getState()).toMatchObject({tripName: '收藏编辑副本', stops: []}); expect(JSON.stringify(useRouteLibrary.getState().favorites[0].snapshot)).toBe(frozen);
});
it('deletes only the chosen plan, clears obsolete return links and never deletes favorites', () => {
  useFavoritesStore.getState().toggle(seedPlaces[0]); useRouteLibrary.getState().toggleFavorite(); const favoriteId = useRouteLibrary.getState().favorites[0].id;
  useRouteLibrary.getState().open(favoriteId); useRouteLibrary.getState().editCopy();
  expect(useTripsStore.getState().remove('trip-a')).toBe(true); expect(useRouteLibrary.getState().backup).toBeNull();
  expect(useRouteLibrary.getState().favorites).toHaveLength(1); expect(useFavoritesStore.getState().places).toHaveLength(1);
  expect(useTripsStore.getState().remove(usePlacesStore.getState().tripId)).toBe(false);
  expect(useTripsStore.getState().error).toContain('至少保留');
});
it('preserves an original plan rename performed while viewing its favorite snapshot', () => {
  useRouteLibrary.getState().toggleFavorite(); const id = useRouteLibrary.getState().favorites[0].id;
  useRouteLibrary.getState().open(id); useTripsStore.getState().rename('trip-a', '重命名原计划');
  expect(usePlacesStore.getState().tripName).toBe('云南自驾'); useRouteLibrary.getState().returnToDraft(); expect(usePlacesStore.getState().tripName).toBe('重命名原计划');
  expect(useRouteLibrary.getState().favorites[0].favoriteName).toBe('云南自驾');
});
it('blocks switching or creating when persistence fails without losing the live plan', () => {
  const id = usePlacesStore.getState().tripId, before = localStorage.getItem(TRIPS_KEY), write = localStorage.setItem;
  vi.spyOn(localStorage, 'setItem').mockImplementation((k, v) => {if (k === IMPORT_JOURNAL_KEY) throw new Error('quota'); write(k, v);});
  expect(useTripsStore.getState().createPlan('未保存的旅行')).toBe(false); expect(usePlacesStore.getState().tripId).toBe(id); expect(localStorage.getItem(TRIPS_KEY)).toBe(before);
  expect(useTripsStore.getState().error).toContain('原有数据已保留');
});
it('enforces the plan limit for both normal copies and favorite copies', () => {
  const original = captureTrip(); useTripsStore.setState({plans: Array.from({length: 30}, (_, i) => ({...original, trip: {...original.trip, tripId: i ? `trip-${i}` : 'trip-a'}}))});
  expect(useTripsStore.getState().createPlan('第 31 份')).toBe(false); expect(useTripsStore.getState().plans).toHaveLength(30);
  useRouteLibrary.getState().toggleFavorite(); useRouteLibrary.getState().open(useRouteLibrary.getState().favorites[0].id); useRouteLibrary.getState().editCopy();
  expect(usePlacesStore.getState().readOnly).toBe(true); expect(useRouteLibrary.getState().error).toContain('30');
});
it('exports every plan in v2, reads v1 backups and merges plans without deleting unrelated local trips', () => {
  useTripsStore.getState().createPlan('第二个计划'); const data = exportBackup(); expect(data.version).toBe(2); expect(data.plans).toHaveLength(2);
  const legacy = {...data, version: 1, plans: undefined, activeTripId: undefined}; const migrated = validateBackup(legacy); expect(migrated.data.plans).toHaveLength(1); expect(migrated.warnings.join()).toContain('旧版');
  useTripsStore.getState().createPlan('本机额外计划');
  importBackup(data, {restoreWorkspace: true, duplicates: 'keep'}, storageFingerprint()); expect(collectPlans()).toHaveLength(3); expect(usePlacesStore.getState().tripName).toBe('第二个计划');
  expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!).tripId).toBe(data.activeTripId); expect(localStorage.getItem(LIBRARY_KEY)).toBeTruthy();
});

it('updates a single plan across draft deletion and restore, including version 1 route records',()=>{
  const trips=useTripsStore.getState();
  const draft=()=>useRouteLibrary.getState().favorites[0];
  const promoted=()=>useTripsStore.getState().plans.filter(t=>t.sourceFavoriteId);
  expect(trips.saveDraft()).toBe(true);
  expect(trips.addFavorite(draft().id)).toBe(true);
  const id=promoted()[0].trip.tripId;
  const backup=exportBackup();
  expect(backup.plans.find(t=>t.sourceFavoriteId)?.sourceTripId).toBe('trip-a');
  for(const t of backup.plans){delete t.sourceTripId;delete t.sourceRevision;}
  importBackup(backup,{duplicates:'replace',restoreWorkspace:true},storageFingerprint());
  expect(promoted()[0].sourceTripId).toBe('trip-a');
  const before=draft().id;
  useRouteLibrary.getState().remove(before);
  usePlacesStore.getState().renameTrip('新名字');
  expect(trips.saveDraft()).toBe(true);
  expect(draft().id).not.toBe(before);
  expect(trips.addFavorite(draft().id)).toBe(true);
  expect(promoted()).toHaveLength(1);
  expect(promoted()[0].trip.tripName).toBe('云南自驾');
  expect(trips.updatePlan(draft().id,id)).toBe(true);
  expect(promoted()[0].trip).toMatchObject({tripName:'新名字',tripId:id});
  expect(trips.remove(id)).toBe(true);
  expect(promoted()).toHaveLength(0);
  expect(draft().tripId).toBe('trip-a');
});

it('restores a separately promoted plan using the local plan ID without duplicating it',()=>{
  const trips=useTripsStore.getState();
  trips.saveDraft();
  const draftId=useRouteLibrary.getState().favorites[0].id;
  trips.addFavorite(draftId);
  const promoted=()=>useTripsStore.getState().plans.filter(t=>t.sourceFavoriteId);
  const original=promoted()[0].trip.tripId;
  trips.activate(original);
  const backup=exportBackup();
  trips.remove(original);
  trips.addFavorite(draftId);
  const local=promoted()[0].trip.tripId;
  expect(local).not.toBe(original);
  trips.rename(local,'本机版本');
  for(const duplicates of ['keep','replace'] as const){
    importBackup(backup,{duplicates,restoreWorkspace:true},storageFingerprint());
    expect(promoted()).toHaveLength(1);
    expect(usePlacesStore.getState()).toMatchObject({tripId:local,tripName:duplicates==='keep'?'本机版本':'云南自驾'});
  }
});

it('copies the saved draft without copying or discarding work in progress',()=>{
  const trips=useTripsStore.getState();
  trips.saveDraft();
  const draft=useRouteLibrary.getState().favorites[0];
  usePlacesStore.getState().addDay();
  expect(trips.saveDraft('独立草稿',draft.id)).toBe(true);
  expect(usePlacesStore.getState().days).toHaveLength(1);
  trips.editDraft(draft.id);
  expect(usePlacesStore.getState().days).toHaveLength(2);
});
