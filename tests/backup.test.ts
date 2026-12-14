import {useTripsStore} from '../apps/web/src/stores/trips-store';
import {defaultBudget} from '../apps/web/src/services/budget';
import {beforeEach, afterEach, it, expect, vi} from 'vitest';
import {usePlacesStore, restoreSaved, STORAGE_KEY} from '../apps/web/src/stores/places-store';
import {useFavoritesStore, FAVORITES_KEY} from '../apps/web/src/stores/favorites-store';
import {useRouteLibrary, LIBRARY_KEY} from '../apps/web/src/stores/route-library-store';
import {useRouteStore} from '../apps/web/src/stores/route-store';
import {seedPlaces} from '../apps/web/src/services/places';
import {exportBackup, importBackup, previewImport, storageFingerprint, backupJson} from '../apps/web/src/services/travel-backup';
import {parseBackup, validateBackup} from '../apps/web/src/services/backup-format';
import {commitImport, recoverPendingImport, IMPORT_JOURNAL_KEY} from '../apps/web/src/services/storage-transaction';
import {routeInputKey} from '../packages/geo-utils/src/route-plan';
import type {DrivingRoute} from '../packages/shared-types/src';

let storage: Map<string, string>;
const options = {duplicates: 'keep' as const, restoreWorkspace: false};
beforeEach(() => {
  useTripsStore.setState({plans:[],activeTripId:'',error:'',message:''});
  storage = new Map();
  vi.stubGlobal('localStorage', {getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => storage.set(k, v), removeItem: (k: string) => storage.delete(k)});
  useFavoritesStore.setState({places: [], message: '', error: ''});
  usePlacesStore.setState({...restoreSaved(null), readOnly: false, selectedId: null});
  usePlacesStore.getState().renameTrip('本机计划');
  usePlacesStore.getState().addStop(seedPlaces[0].id);
  useRouteStore.getState().hydrate('trip-local', 'recommended', {});
  useRouteLibrary.setState({favorites: [], backup: null, viewingId: null, editingId: null, error: '', message: ''});
});
afterEach(() => vi.unstubAllGlobals());
it('retains private budget settings in local backups and favorite snapshots',()=>{
  const budget={...defaultBudget,people:2,room:356,tickets:{[seedPlaces[0].id]:80}};
  usePlacesStore.getState().setBudget(budget);
  useRouteLibrary.getState().toggleFavorite();
  usePlacesStore.getState().setBudget({...budget,people:5});
  const {data}=validateBackup(JSON.parse(backupJson()));
  expect(data.favoriteRoutes[0].snapshot.trip.budget).toEqual(budget);
  expect(data.workspace.draft.trip.budget?.people).toBe(5);
});
function file() {
  useFavoritesStore.getState().toggle(seedPlaces[0]);
  useRouteLibrary.getState().toggleFavorite();
  const data = exportBackup(); data.plans = data.plans.map(p => p.trip.tripId === data.activeTripId ? data.workspace.draft : p); return data;
}
it('round trips the versioned format, coordinates and stable IDs without exporting temporary state or unrelated secrets', () => {
  usePlacesStore.setState({region: 'yunnan'});
  const data = file();
  usePlacesStore.setState({selectedId: seedPlaces[0].id});
  localStorage.setItem('AMAP_WEB_SERVICE_KEY', 'server-only-sentinel');
  const text = backupJson(), parsed = parseBackup(text);
  expect(parsed.data.favoritePlaces[0].place.coordinate).toEqual(seedPlaces[0].coordinate);
  expect(parsed.data.favoritePlaces[0].place.image).toEqual(seedPlaces[0].image);
  expect(parsed.data.workspace.draft.trip.tripId).toBe(data.workspace.draft.trip.tripId);
  expect(text).not.toContain('selectedId'); expect(text).not.toContain('server-only-sentinel');
  expect(parsed.data.workspace.draft.trip.region).toBe('yunnan');
  expect(restoreSaved(parsed.data.workspace.draft.trip).region).toBe('yunnan');
  expect(parsed.warnings).toEqual([]);
});
it('defaults to merging favorites while retaining the current working plan and local duplicate IDs', () => {
  const data = file(); data.favoritePlaces[0].place.name = '文件版本'; data.favoriteRoutes[0].favoriteName = '文件路线';
  usePlacesStore.getState().renameTrip('继续编辑的本机计划');
  const id = useFavoritesStore.getState().places[0].id;
  expect(previewImport(data, options).places).toMatchObject({added: 0, duplicates: 1});
  importBackup(data, options, storageFingerprint());
  expect(usePlacesStore.getState().tripName).toBe('继续编辑的本机计划');
  expect(useFavoritesStore.getState().places[0].place.name).toBe(seedPlaces[0].name);
  importBackup(data, {...options, duplicates: 'replace'}, storageFingerprint());
  expect(useFavoritesStore.getState().places[0]).toMatchObject({id, place: {name: '文件版本'}});
  expect(useRouteLibrary.getState().favorites[0].favoriteName).toBe('文件路线');
  expect(useRouteLibrary.getState().favorites).toHaveLength(1);
});
it('explicitly restores the workspace and strategy, removes temporary selection and persists the new draft', () => {
  const data = file(); data.workspace.draft.strategy = 'avoid-highway';
  usePlacesStore.getState().renameTrip('被替换的行程');
  importBackup(data, {...options, duplicates:'replace', restoreWorkspace: true}, storageFingerprint());
  expect(usePlacesStore.getState()).toMatchObject({tripName: '本机计划', readOnly: false, selectedId: null, temporarySelection: null, routeViewMode: 'overview'});
  expect(useRouteStore.getState().strategy).toBe('avoid-highway');
  expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!).tripName).toBe('本机计划');
  expect(localStorage.getItem('travelmap-route-strategy')).toBe('avoid-highway');
  expect(localStorage.getItem(IMPORT_JOURNAL_KEY)).toBeNull();
});
it('rejects malformed, future-version and broken-reference files before touching storage', () => {
  const data = file(), before = storageFingerprint();
  expect(() => parseBackup('{oops')).toThrow('JSON');
  expect(() => validateBackup({...data, version: 999})).toThrow('版本不支持');
  data.workspace.draft.trip.stops[0].placeId = 'missing-place';
  expect(() => importBackup(data, options, before)).toThrow('缺失地点');
  expect(storageFingerprint()).toBe(before);
});
it('rejects invalid coordinates, strips unsafe URLs and ignores unknown fields', () => {
  const data = file();
  const p = data.favoritePlaces[0].place as any; p.sourceUrl = 'javascript:alert(1)'; p.secret = 'unrelated';
  const parsed = validateBackup(data).data.favoritePlaces[0].place;
  expect(parsed.sourceUrl).toBeUndefined(); expect(parsed).not.toHaveProperty('secret');
  p.coordinate.coordinateSystem = 'GCJ-02'; expect(() => validateBackup(data)).toThrow('WGS84');
});
it('preserves valid road geometry, recalculates summaries, and warns when invalid caches are dropped', () => {
  usePlacesStore.getState().addStop(seedPlaces[1].id);
  const data = file(), points = seedPlaces.slice(0, 2).map(p => ({id: p.id, name: p.name, coordinate: p.coordinate}));
  const route: DrivingRoute = {id: 'road', dayId: 'day-1', strategy: 'recommended', provider: 'fixture', coordinateSystem: 'WGS84', updatedAt: new Date().toISOString(), complete: true, totalDistanceMeters: 999, totalDurationSeconds: 999,
    segments: [{id: 'seg', originId: points[0].id, destinationId: points[1].id, originName: points[0].name, destinationName: points[1].name, status: 'ready', distanceMeters: 1200, durationSeconds: 180, geometry: points.map(p => [p.coordinate.longitude, p.coordinate.latitude]), roads: [], warnings: [], updatedAt: new Date().toISOString()}]};
  data.workspace.draft.cache = {'day-1': {inputKey: routeInputKey(points, 'recommended'), route}};
  const valid = validateBackup(data);
  expect(valid.data.workspace.draft.statistics).toMatchObject({distance: 1200, duration: 180, segments: 1});
  expect(valid.data.workspace.draft.cache['day-1'].route.segments[0].geometry).toEqual(route.segments[0].geometry);
  route.segments[0].geometry[0] = [999, 999];
  const invalid = validateBackup(data); expect(invalid.warnings.length).toBeGreaterThan(0);
  expect(invalid.data.workspace.draft.cache).toEqual({}); expect(invalid.data.workspace.draft.trip.stops).toHaveLength(2);
});
it('exports the original draft during read-only viewing and preserves both drafts during copy editing', () => {
  file(); const id = useRouteLibrary.getState().favorites[0].id;
  usePlacesStore.getState().renameTrip('原行程新名称'); useRouteLibrary.getState().open(id);
  expect(exportBackup().workspace.draft.trip.tripName).toBe('原行程新名称');
  useRouteLibrary.getState().editCopy(); usePlacesStore.getState().renameTrip('副本');
  const data = exportBackup();
  expect(data.workspace).toMatchObject({draft: {trip: {tripName: '副本'}}, returnTrip: {trip: {tripName: '原行程新名称'}}, editingRouteId: id});
  importBackup(data, {...options, duplicates:'replace', restoreWorkspace: true}, storageFingerprint());
  useRouteLibrary.getState().returnToDraft(); expect(usePlacesStore.getState().tripName).toBe('原行程新名称');
});
it('rolls back all storage keys on a mid-import quota failure and keeps memory unchanged', () => {
  const data = file(), before = storageFingerprint(), memory = usePlacesStore.getState();
  let writes = 0;
  vi.spyOn(localStorage, 'setItem').mockImplementation((k, v) => {if (++writes === 3) throw new Error('quota'); storage.set(k, v);});
  expect(() => importBackup(data, {...options, restoreWorkspace: true}, before)).toThrow('原有数据已保留');
  expect(storageFingerprint()).toBe(before); expect(usePlacesStore.getState()).toBe(memory);
  expect(storage.has(IMPORT_JOURNAL_KEY)).toBe(false);
});
it('recovers an interrupted import before reading stores and rejects stale previews', () => {
  const data = file(), before = storageFingerprint();
  const entries = [STORAGE_KEY, FAVORITES_KEY, LIBRARY_KEY, 'travelmap-route-strategy'].map(k => [k, localStorage.getItem(k)]);
  localStorage.setItem(IMPORT_JOURNAL_KEY, JSON.stringify({version: 1, before: entries})); localStorage.setItem(STORAGE_KEY, 'partial write');
  recoverPendingImport(); expect(storageFingerprint()).toBe(before);
  usePlacesStore.getState().renameTrip('外部修改');
  expect(() => importBackup(data, options, before)).toThrow('发生了变化');
});
it('reports journal-allocation failures without invoking the memory update', () => {
  const apply = vi.fn(); vi.spyOn(localStorage, 'setItem').mockImplementation(() => {throw new Error('quota');});
  expect(() => commitImport({[STORAGE_KEY]: '{}'}, apply)).toThrow('原有数据已保留'); expect(apply).not.toHaveBeenCalled();
});
