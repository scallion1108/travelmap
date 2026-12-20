import {routeStops} from './journey';
import type {Place, DailyRouteCache, DrivingRoute} from '@travelmap/shared-types';
import {assertWgs84} from '@travelmap/geo-utils';
import {categories, seedPlaces, withCatalogImage} from './places';
import {restoreSaved, type Saved} from '../stores/places-store';
import {validateSnapshot, type TripSnapshot, type FavoriteRoute} from '../stores/route-library-store';
import type {FavoritePlace} from '../stores/favorites-store';
import {validStartDate} from './trip-days';

export const MAX_BACKUP_BYTES = 64 * 1024 * 1024;
export interface TravelBackup {
  format: 'TravelMapBackup';
  version: 2;
  plans: TripSnapshot[];
  activeTripId: string;
  exportedAt: string;
  workspace: {draft: TripSnapshot; returnTrip: TripSnapshot | null; editingRouteId: string | null};
  favoritePlaces: FavoritePlace[];
  favoriteRoutes: FavoriteRoute[];
  bookmarks?: FavoriteRoute[];
}
export interface BackupPreview {data: TravelBackup; warnings: string[]}
type ObjectValue = Record<string, any>;
function object(value: unknown, label: string): ObjectValue {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${label}格式不正确。`);
  return value as ObjectValue;
}
function string(value: unknown, label: string, max = 160, empty = false): string {
  if (typeof value !== 'string' || value.length > max || (!empty && !value.trim())) throw new Error(`${label}不正确。`);
  return value;
}
function array(value: unknown, label: string, max: number): any[] {
  if (!Array.isArray(value) || value.length > max) throw new Error(`${label}格式不正确或数量超限。`);
  return value;
}
function date(value: unknown, label: string) {
  const result = string(value, label, 80);
  if (!Number.isFinite(Date.parse(result))) throw new Error(`${label}不正确。`);
  return result;
}
function url(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > 4000) return;
  try { const parsed = new URL(value); if (['http:', 'https:'].includes(parsed.protocol)) return parsed.href; } catch { /* omit unsafe links */ }
}
function unique<T>(items: T[], key: (item: T) => string, label: string) {
  if (new Set(items.map(key)).size !== items.length) throw new Error(`${label}存在重复 ID，请检查备份。`);
}
// Explicit fields prevent imported HTML/URLs or unrelated properties entering the app/export.
function place(value: unknown): Place {
  const p = object(value, '地点');
  try { assertWgs84(p.coordinate); } catch { throw new Error('地点坐标必须为有效的 WGS84 经纬度。'); }
  if (!Object.hasOwn(categories, p.category)) throw new Error('地点类别不支持。');
  const result: Place = {
    id: string(p.id, '地点 ID', 160), name: string(p.name, '地点名称'),
    address: string(p.address, '地点地址', 4000, true), category: p.category,
    source: string(p.source, '地点来源', 80), sourceId: string(p.sourceId, '来源 ID', 160),
    coordinate: {longitude: p.coordinate.longitude, latitude: p.coordinate.latitude, coordinateSystem: 'WGS84'},
    updatedAt: date(p.updatedAt, '地点更新时间'),
  };
  if (result.source === 'user' && (!result.id.startsWith('custom-') || result.name.length > 80)) throw new Error('自定义地点 ID 或名称不正确。');
  if (result.source === 'amap' && (!/^[A-Za-z0-9]{5,40}$/.test(result.sourceId) || result.id !== `amap-${result.sourceId}`)) throw new Error('在线地点 ID 不匹配。');
  if (p.description !== undefined) result.description = string(p.description, '地点备注', 10000, true);
  if (url(p.sourceUrl)) result.sourceUrl = url(p.sourceUrl);
  if (p.coordinateRole === 'representative' || p.coordinateRole === 'user-picked') result.coordinateRole = p.coordinateRole;
  if (p.addressProvider === 'amap') result.addressProvider = 'amap';
  if (p.fetchedAt !== undefined) result.fetchedAt = date(p.fetchedAt, '地点查询时间');
  if (Number.isSafeInteger(p.sourceRevision)) result.sourceRevision = p.sourceRevision;
  if (p.originalCoordinate?.coordinateSystem === 'GCJ-02') {
    const {longitude, latitude} = p.originalCoordinate;
    if (!Number.isFinite(longitude) || !Number.isFinite(latitude) || Math.abs(longitude) > 180 || Math.abs(latitude) > 90) throw new Error('地点原始坐标不正确。');
    result.originalCoordinate = {longitude, latitude, coordinateSystem: 'GCJ-02'};
    if (p.coordinateConversion === 'gcj02-iterative-approx') result.coordinateConversion = p.coordinateConversion;
  }
  if (p.image && url(p.image.url) && url(p.image.sourceUrl)) result.image = {
    url: url(p.image.url)!, sourceUrl: url(p.image.sourceUrl)!, licenseUrl: url(p.image.licenseUrl),
    author: string(p.image.author, '图片作者', 500, true), license: string(p.image.license, '图片许可', 500, true),
  };
  return withCatalogImage(result);
}

function trip(value: unknown): Saved {
  const t = object(value, '旅行计划');
  if (!/^[\w-]{1,100}$/.test(string(t.tripId, '旅行 ID', 100))) throw new Error('旅行 ID 不正确。');
  string(t.tripName, '旅行名称', 80); date(t.createdAt, '旅行创建时间'); date(t.updatedAt, '旅行更新时间');
  if (t.travelMode !== 'china-driving') throw new Error('此版本仅支持中国自驾旅行。');
  if (t.startDate !== '' && !validStartDate(t.startDate)) throw new Error('旅行出发日期不正确。');
  const days = array(t.days, '旅行日', 30).map(d => {
    object(d, '旅行日');
    if (typeof d.id !== 'string' || !/^[a-zA-Z0-9-]{1,80}$/.test(d.id)) throw new Error('旅行日 ID 不正确。');
    return {id: d.id,flightTiming:d.flightTiming,rental:d.rental,...(typeof d.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(d.color) ? {color: d.color} : {})};
  });
  if (!days.length) throw new Error('旅行至少需要一天。');
  unique(days, d => d.id, '旅行日');
  const customPlaces = array(t.customPlaces, '自定义地点', 200).map(place);
  const onlinePlaces = array(t.onlinePlaces, '在线地点', 500).map(place);
  const snapshotPlaces = array(t.snapshotPlaces, '景点资料', 1000).map(place);
  unique([...customPlaces, ...onlinePlaces, ...snapshotPlaces], p => p.id, '地点资料');
  const ids = new Set([...seedPlaces, ...customPlaces, ...onlinePlaces, ...snapshotPlaces].map(p => p.id));
  const stops = array(t.stops, '每日目的地', 10000).map(s => {
    if (!s || !ids.has(s.placeId) || !days.some(d => d.id === s.dayId) || !['visit', 'lodging', 'waypoint'].includes(s.role)) throw new Error('行程中存在缺失地点、无效日期或无效用途。');
    return {placeId: s.placeId, dayId: s.dayId, role: s.role, stay:s.stay,visitMinutes:s.visitMinutes,carryOver:s.carryOver};
  });
  unique(stops, s => JSON.stringify([s.dayId, s.placeId]), '同一天的目的地');
  const favorites = array(t.favorites, '地点收藏引用', 10000).map(id => string(id, '地点收藏 ID'));
  const clean = restoreSaved({...t, days, stops, customPlaces, onlinePlaces, snapshotPlaces, favorites});
  if (clean.customPlaces.length !== customPlaces.length || clean.onlinePlaces.length !== onlinePlaces.length || clean.snapshotPlaces.length !== snapshotPlaces.length) throw new Error('地点来源、ID 或引用不匹配。');
  return {...clean, region: typeof t.region === 'string' ? t.region.slice(0, 80) : 'southwest'};
}

function snapshot(value: unknown, warnings: string[]): TripSnapshot {
  const raw = object(value, '路线快照');
  if (raw.snapshotVersion !== 1) throw new Error('路线快照版本不支持，请使用较新版本的 TravelMap。');
  const plan = trip(raw.trip), cache: Record<string, DailyRouteCache> = {};
  for (const [id, entry] of Object.entries(object(raw.cache, '道路缓存'))) {
    const e = entry as any, r = e?.route;
    if (!r || !Array.isArray(r.segments)) { warnings.push('无效道路缓存已忽略，将按地点重新规划。'); continue; }
    const route = {id: typeof r.id === 'string' ? r.id : `route-${id}`, dayId: id, strategy: raw.strategy, coordinateSystem: r.coordinateSystem,
      provider: typeof r.provider === 'string' ? r.provider : 'amap', updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : '',
      segments: r.segments.map((s: any) => s && ({id: typeof s.id === 'string' ? s.id : `${s.originId}>${s.destinationId}`, originId: s.originId, destinationId: s.destinationId,
        originName: typeof s.originName === 'string' ? s.originName : '', destinationName: typeof s.destinationName === 'string' ? s.destinationName : '',
        ...(Number.isFinite(s.tollYuan)&&s.tollYuan>=0?{tollYuan:s.tollYuan}:{}),
        status: s.status, distanceMeters: s.distanceMeters, durationSeconds: s.durationSeconds, geometry: s.geometry,
        roads: Array.isArray(s.roads) ? s.roads.filter((x: unknown) => typeof x === 'string') : [], warnings: s.warnings,
        error: typeof s.error === 'string' ? s.error : undefined, updatedAt: typeof s.updatedAt === 'string' ? s.updatedAt : ''})),
    } as DrivingRoute;
    cache[id] = {inputKey: e.inputKey, route};
  }
  const clean = validateSnapshot({snapshotVersion: 1, trip: plan, strategy: raw.strategy, cache,sharedOrigin:raw.sharedOrigin,sourceFavoriteId:raw.sourceFavoriteId,sourceTripId:raw.sourceTripId,sourceRevision:raw.sourceRevision});
  if (!clean) throw new Error('路线策略不支持。');
  if (Object.keys(clean.cache).length !== Object.keys(cache).length) warnings.push('部分道路缓存失效，已保留地点和规划参数，打开时可重新计算。');
  // Recompute totals from validated roads; never trust imported summary numbers.
  clean.statistics = {distance: 0, duration: 0, segments: 0, complete: true};
  for (const day of clean.trip.days) {
    const route = clean.cache[day.id]?.route;
    if (!route) { if (routeStops(clean.trip,day.id).length >= 2) clean.statistics.complete = false; continue; }
    clean.statistics.complete &&= route.complete;
    for (const segment of route.segments) if (segment.status === 'ready') {
      clean.statistics.distance += segment.distanceMeters!; clean.statistics.duration += segment.durationSeconds!; clean.statistics.segments++;
    }
  }
  return clean;
}

export {snapshot as validateTripSnapshot};

export function validateBackup(value: unknown): BackupPreview {
  const raw = object(value, '备份文件'), warnings: string[] = [];
  if (raw.format !== 'TravelMapBackup') throw new Error('请选择 TravelMap 导出的备份 JSON 文件。');
  if (![1, 2].includes(raw.version)) throw new Error('备份版本不支持，请升级 TravelMap 后重试；原有数据未修改。');
  const workspace = object(raw.workspace, '行程工作区');
  const draft = snapshot(workspace.draft, warnings);
  const returnTrip = workspace.returnTrip === null ? null : snapshot(workspace.returnTrip, warnings);
  const favoritePlaces = array(raw.favoritePlaces, '地点收藏', 10000).map(f => {
    object(f, '地点收藏'); const p = place(f.place);
    if (f.destinationId !== p.id) throw new Error('地点收藏 ID 不匹配。');
    return {id: string(f.id, '收藏 ID'), destinationId: p.id, place: p, favoritedAt: f.favoritedAt === null ? null : date(f.favoritedAt, '收藏日期')};
  });
  const favoriteRoutes = array(raw.favoriteRoutes, '路线草稿', 30).map(f => {
    object(f, '路线草稿'); const route = snapshot(f.snapshot, warnings);
    if (f.tripId !== route.trip.tripId) throw new Error('路线草稿与旅行 ID 不匹配。');
    return {id: string(f.id, '收藏 ID'), tripId: f.tripId, favoriteName: string(f.favoriteName, '收藏名称', 80), favoritedAt: date(f.favoritedAt, '收藏日期'), snapshot: route};
  });
  const bookmarks = array(raw.bookmarks??[], '路线收藏', 10000).map(f=>{
    object(f,'路线收藏');
    const clean=snapshot(f.snapshot,warnings), {tripId,tripName}=clean.trip;
    if(!/^shared-[0-9a-f]{64}$/.test(tripId)||tripId!==f.tripId)throw new Error('分享路线 ID 不匹配。');
    return {id:tripId,tripId,favoriteName:tripName,favoritedAt:date(f.favoritedAt,'收藏日期'),snapshot:clean};
  });
  unique(bookmarks,b=>b.tripId,'路线收藏');
  unique(favoritePlaces, f => f.id, '地点收藏'); unique(favoritePlaces, f => f.destinationId, '地点收藏');
  unique(favoriteRoutes, f => f.id, '路线草稿'); unique(favoriteRoutes, f => f.tripId, '路线草稿');
  const editingRouteId = workspace.editingRouteId === null ? null : string(workspace.editingRouteId, '编辑中的收藏 ID');
  if (editingRouteId && (!returnTrip || !favoriteRoutes.some(f => f.id === editingRouteId))) warnings.push('原编辑收藏已不存在，行程将作为普通可编辑计划恢复。');
  const plans: TripSnapshot[] = raw.version === 1
    ? [...new Map([...(returnTrip ? [returnTrip] : []), draft].map(p => [p.trip.tripId, p])).values()]
    : array(raw.plans, '旅行计划', 30).map(p => snapshot(p, warnings));
  unique(plans, p => p.trip.tripId, '旅行计划');
  const activeTripId = raw.version === 1 ? draft.trip.tripId : string(raw.activeTripId, '当前旅行 ID', 100);
  const active = plans.find(p => p.trip.tripId === activeTripId);
  if (!active || activeTripId !== draft.trip.tripId || JSON.stringify(active) !== JSON.stringify(draft)) throw new Error('当前行程与计划库不一致，请检查备份。');
  if (returnTrip && !plans.some(p => p.trip.tripId === returnTrip.trip.tripId)) throw new Error('返回行程不在备份计划库中。');
  if (raw.version === 1) warnings.push('已兼容读取旧版备份，原行程和编辑副本将作为独立计划恢复。');
  return {data: {format: 'TravelMapBackup', version: 2, plans, activeTripId, exportedAt: date(raw.exportedAt, '备份日期'),
    workspace: {draft, returnTrip, editingRouteId: returnTrip && favoriteRoutes.some(f => f.id === editingRouteId) ? editingRouteId : null}, favoritePlaces, favoriteRoutes, bookmarks}, warnings: [...new Set(warnings)]};
}

export function parseBackup(text: string): BackupPreview {
  if (new TextEncoder().encode(text).length > MAX_BACKUP_BYTES) throw new Error('备份文件不能超过 64 MB。');
  let raw: unknown;
  try { raw = JSON.parse(text.replace(/^\uFEFF/, '')); } catch { throw new Error('文件不是有效的 JSON，原有数据未修改。'); }
  return validateBackup(raw);
}
