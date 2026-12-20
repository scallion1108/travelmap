import {beforeEach, afterEach, it, expect, vi} from 'vitest';
import {gzipSync} from 'node:zlib';
import {defaultBudget} from '../apps/web/src/services/budget';
import {exportBackup,importBackup,storageFingerprint} from "../apps/web/src/services/travel-backup";
import {defaultShare,shareDocument,readShareFile,createShareLink, readShareLink, MAX_SHARE_BYTES} from '../apps/web/src/services/trip-share';
import {captureTrip, useRouteLibrary} from '../apps/web/src/stores/route-library-store';
import {restoreSaved, usePlacesStore, STORAGE_KEY} from '../apps/web/src/stores/places-store';
import {useTripsStore, initializeTrips, TRIPS_KEY} from '../apps/web/src/stores/trips-store';
import {useRouteStore} from '../apps/web/src/stores/route-store';
import {useFavoritesStore} from '../apps/web/src/stores/favorites-store';
import {seedPlaces} from '../apps/web/src/services/places';
import {routeInputKey} from '../packages/geo-utils/src/route-plan';
import {IMPORT_JOURNAL_KEY} from '../apps/web/src/services/storage-transaction';

let dispose: (() => void) | undefined;
beforeEach(() => {
  const data = new Map<string, string>();
  vi.stubGlobal('localStorage', {getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => data.set(k, v), removeItem: (k: string) => data.delete(k)});
  useFavoritesStore.setState({places: [], error: '', message: ''});
  useRouteLibrary.setState({favorites: [], bookmarks: [], backup: null, viewingShared: false, viewingId: null, editingId: null, error: ''});
  useTripsStore.setState({plans: [], activeTripId: '', error: ''});
  usePlacesStore.setState({...restoreSaved({tripId: 'original', tripName: '两日云南旅行', days: [{id: 'day-1'}, {id: 'day-2'}], stops: seedPlaces.slice(0, 2).map(p => ({placeId: p.id, role: 'visit', dayId: 'day-1'}))}), readOnly: false});
  useRouteStore.getState().hydrate('original', 'recommended', {});
});
afterEach(() => {dispose?.(); dispose = undefined; vi.unstubAllGlobals();});
const packed = (value: unknown) => '#trip=v1.' + gzipSync(JSON.stringify(value)).toString('base64url');

it('keeps a single flight in the local plan and excludes it from sharing',async()=>{
  const row={date:'2027-01-22',origin:'sha',destination:'ljg',number:'MU1234',depart:'09:00',arrive:'12:45',
    price:1200,from:'虹桥机场',to:'三义机场',overnight:false,captured:Date.now(),source:'page' as const};
  const p=usePlacesStore.getState();
  p.addFlight(row);
  p.setBudget({...defaultBudget,people:3,room:520});
  p.addFlight({...row,price:999});
  const timing={start:'08:00',pickup:75,stay:45,lead:135};
  p.setFlightTiming('day-1',timing);
  const original=captureTrip();
  expect(original.trip.days[0].flightTiming).toEqual(timing);
  expect(original.trip.flights).toEqual([row]);
  expect(restoreSaved(JSON.parse(localStorage.getItem(STORAGE_KEY)!)).flights).toEqual([row]);
  const {url}=await createShareLink(original,'https://example.com/');
  const shared=(await readShareLink(new URL(url).hash)).snapshot.trip;
  expect(shared.flights).toEqual([]);
  expect(shared.budget).toBeNull();
  expect(captureTrip().trip.budget?.room).toBe(520);
  expect(shared.days[0].flightTiming).toBeUndefined();
  expect(captureTrip().trip.days[0].flightTiming).toEqual(timing);
  expect(captureTrip().trip.flights).toEqual([row]);
});

it('shares only the current destinations, retains stable IDs and isolates the shared trip ID', async () => {
  const privatePlace = {...seedPlaces[0], id: 'custom-private', sourceId: 'custom-private', source: 'user', name: '未加入行程的私有地点'};
  usePlacesStore.setState({customPlaces: [privatePlace], favorites: [seedPlaces[2].id]});
  const original = captureTrip(), before = JSON.stringify(original);
  const result = await createShareLink(original, 'https://example.com/?private=1#old');
  expect(result.url).toMatch(/^https:\/\/example.com\/#trip=v1\./);
  const {snapshot} = await readShareLink(new URL(result.url).hash);
  expect(snapshot.trip.stops).toEqual(original.trip.stops); expect(snapshot.trip.days).toEqual(original.trip.days);
  expect(snapshot.trip.favorites).toEqual([]); expect(snapshot.trip.customPlaces).toEqual([]);
  expect(snapshot.trip.snapshotPlaces.map(p => p.id)).toEqual(seedPlaces.slice(0, 2).map(p => p.id));
  expect(snapshot.trip.tripId).toMatch(/^shared-/); expect(snapshot.trip.routeViewMode).toBe('overview');
  expect(JSON.stringify(original)).toBe(before);
});

function withRoad() {
  const snapshot = captureTrip(), points = seedPlaces.slice(0, 2).map(p => ({id: p.id, name: p.name, coordinate: p.coordinate}));
  snapshot.cache['day-1'] = {inputKey: routeInputKey(points, 'recommended'), route: {id: 'road', dayId: 'day-1', strategy: 'recommended', coordinateSystem: 'WGS84', provider: 'amap', complete: true, updatedAt: '2026-12-11', totalDistanceMeters: 1234, totalDurationSeconds: 456,
    segments: [{id: 'segment', originId: points[0].id, destinationId: points[1].id, originName: points[0].name, destinationName: points[1].name, status: 'ready', distanceMeters: 1234, durationSeconds: 456, geometry: [[100, 27], [100.01, 27.02], [100.04, 27.07]], roads: ['测试道路'], warnings: [], updatedAt: '2026-12-11'}]}};
  return snapshot;
}
it('preserves real geometry and recomputes statistics instead of trusting shared totals', async () => {
  const original = withRoad(); original.statistics.distance = 99999999;
  const link = await createShareLink(original, 'https://example.com');
  expect(link.recalculatesRoutes).toBe(false);
  const {snapshot} = await readShareLink(new URL(link.url).hash);
  expect(snapshot.cache['day-1'].route.segments[0].geometry).toEqual(original.cache['day-1'].route.segments[0].geometry);
  expect(snapshot.statistics).toMatchObject({distance: 1234, duration: 456});
});
it('falls back to all routing parameters when geometry exceeds the link budget', async () => {
  const original = withRoad();
  original.cache['day-1'].route.segments[0].geometry = Array.from({length: 65000}, (_, i) => [100 + Math.sin(i) * .1, 27 + Math.cos(i) * .1]);
  const link = await createShareLink(original, 'https://example.com');
  expect(link.recalculatesRoutes).toBe(true); expect(link.url.length).toBeLessThan(48000);
  const {snapshot, warnings} = await readShareLink(new URL(link.url).hash);
  expect(snapshot.cache).toEqual({}); expect(snapshot.trip.stops).toEqual(original.trip.stops); expect(warnings.length).toBeGreaterThan(0);
});
it('rejects malformed, truncated, oversized, wrong-version and invalid-coordinate shares', async () => {
  for (const hash of ['#trip=v2.abc', '#trip=v1.not-gzip', '#trip=v1.' + 'a'.repeat(48001), packed({format: 'Wrong', version: 1}), '#trip=v1.' + gzipSync('x'.repeat(MAX_SHARE_BYTES + 1)).toString('base64url')]) await expect(readShareLink(hash)).rejects.toThrow();
  const snapshot = captureTrip(); snapshot.trip.snapshotPlaces[0].coordinate.longitude = 900;
  await expect(readShareLink(packed({format: 'TravelMapShare', version: 1, snapshot}))).rejects.toThrow('坐标');
  usePlacesStore.setState({stops: []}); await expect(createShareLink(captureTrip(), 'https://example.com')).rejects.toThrow('目的地');
});
it('never overwrites the recipient draft while viewing and saves an independent editable plan', async () => {
  dispose = initializeTrips(); const original = localStorage.getItem(STORAGE_KEY);
  const shared = (await readShareLink(new URL((await createShareLink(captureTrip(), 'https://example.com')).url).hash)).snapshot;
  shared.trip.tripName = '朋友的行程';
  expect(useRouteLibrary.getState().openShared(shared)).toBe(true);
  usePlacesStore.getState().selectDay('day-2'); usePlacesStore.getState().renameTrip('should not change');
  expect(localStorage.getItem(STORAGE_KEY)).toBe(original); expect(useTripsStore.getState().plans).toHaveLength(1);
  expect(useTripsStore.getState().saveSharedCopy(captureTrip())).toBe(true);
  expect(usePlacesStore.getState().readOnly).toBe(false); expect(usePlacesStore.getState().tripId).not.toBe(shared.trip.tripId);
  expect(useTripsStore.getState().plans).toHaveLength(2); expect(JSON.parse(localStorage.getItem(TRIPS_KEY)!).plans).toHaveLength(2);
  usePlacesStore.getState().renameTrip('我的修改'); expect(shared.trip.tripName).toBe('朋友的行程');
  useTripsStore.getState().activate('original'); expect(usePlacesStore.getState().tripName).toBe('两日云南旅行');
});
it('keeps the shared view and recipient data intact when saving a copy fails', () => {
  dispose = initializeTrips(); const snapshot = captureTrip(); snapshot.trip.tripId = 'shared-other';
  useRouteLibrary.getState().openShared(snapshot); const before = localStorage.getItem(TRIPS_KEY), write = localStorage.setItem;
  vi.spyOn(localStorage, 'setItem').mockImplementation((key, value) => {if (key === IMPORT_JOURNAL_KEY) throw new Error('quota'); write(key, value);});
  expect(useTripsStore.getState().saveSharedCopy(snapshot)).toBe(false);
  expect(localStorage.getItem(TRIPS_KEY)).toBe(before); expect(usePlacesStore.getState().readOnly).toBe(true); expect(useRouteLibrary.getState().viewingShared).toBe(true);
});

it('redacts lodging, date, notes and related geometry from the serialized document',async()=>{
  const original=withRoad();
  original.trip.stops[1].role='lodging';
  original.trip.startDate='2032-12-23';
  original.trip.snapshotPlaces[0].description='私人留言';
  original.trip.snapshotPlaces[1].name='私人旅馆';
  original.trip.budget={...defaultBudget,people:2,room:888};
  const doc=shareDocument(original,{...defaultShare,dates:false,lodging:false});
  const raw=JSON.stringify(doc);
  for(const secret of ['私人旅馆','私人留言','测试道路','2032-12-23',original.trip.stops[1].placeId])
    expect(raw).not.toContain(secret);
  expect(doc.snapshot.trip.budget).toBeNull();
  expect(doc.snapshot.cache).toEqual({});
  expect(doc.snapshot.trip.stops).toHaveLength(1);
  const extra=shareDocument(original,{...defaultShare,notes:true,budget:true});
  expect(extra.snapshot.trip.budget?.room).toBe(888);
  expect(extra.snapshot.trip.snapshotPlaces[0].description).toBe('私人留言');
  expect(extra.snapshot.trip.stops).toHaveLength(2);
});

it('keeps the same source across file, link and old snapshots without allowing silent replacement',async()=>{
  dispose=initializeTrips();
  const original=captureTrip();
  const link=await createShareLink(original,'https://example.com');
  const first=(await readShareLink(new URL(link.url).hash)).snapshot;
  const legacy=(await readShareLink(packed({format:'TravelMapShare',version:1,snapshot:original}))).snapshot;
  original.trip.tripName='改版';
  const file=new File([JSON.stringify(shareDocument(original))],'example.json');
  const next=(await readShareFile(file)).snapshot;
  expect(first.trip.tripId).toBe(next.trip.tripId);
  expect(first.trip.tripId).toBe(legacy.trip.tripId);
  const lib=useRouteLibrary.getState();
  expect(lib.bookmark(first)).toBe(true);
  expect(lib.bookmark(next)).toBe(false);
  expect(useRouteLibrary.getState().bookmarks[0].favoriteName).toBe('两日云南旅行');
  expect(lib.bookmark(next,true)).toBe(true);
  expect(useRouteLibrary.getState().bookmarks).toHaveLength(1);
  const trips=useTripsStore.getState();
  expect(trips.saveSharedCopy(first)).toBe(true);
  expect(trips.saveSharedCopy(next)).toBe(true);
  expect(useRouteLibrary.getState().favorites).toHaveLength(1);
  const backup=exportBackup();
  useRouteLibrary.getState().unbookmark(first.trip.tripId);
  expect(useRouteLibrary.getState().bookmarks).toHaveLength(0);
  importBackup(backup,{restoreWorkspace:false,duplicates:'keep'},storageFingerprint());
  expect(useRouteLibrary.getState().bookmarks[0].favoriteName).toBe('改版');
  expect(useRouteLibrary.getState().favorites[0].snapshot.sharedOrigin).toBe(first.trip.tripId);
  expect(trips.saveSharedCopy(next,true)).toBe(true);
  expect(useRouteLibrary.getState().favorites).toHaveLength(2);
});

it('includes flight prices only when both flight and date sharing are enabled',async()=>{
  const row={date:'2027-01-22',origin:'sha',destination:'ljg',number:'MU1234',depart:'09:00',arrive:'12:45',
    price:1200,from:'虹桥机场',to:'三义机场',overnight:false,captured:Date.now(),source:'page' as const};
  usePlacesStore.getState().addFlight(row);
  const snapshot=captureTrip();
  const link=await createShareLink(snapshot,'https://example.com',{...defaultShare,flights:true});
  expect((await readShareLink(new URL(link.url).hash)).snapshot.trip.flights).toEqual([row]);
  expect(shareDocument(snapshot,{...defaultShare,dates:false,flights:true}).snapshot.trip.flights).toHaveLength(0);
  await expect(readShareFile(new File(['{}'],'x.json'))).rejects.toThrow();
});
