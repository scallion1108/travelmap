import type {TripSnapshot} from '../stores/route-library-store';
import {validateTripSnapshot} from './backup-format';
import {SHARE_PREFIX} from './share-url';

// The fragment stays in the browser. No server database or temporary disk is needed.
export const MAX_SHARE_CHARS = 48000;
export const MAX_SHARE_BYTES = 2 * 1024 * 1024;
const encoder = new TextEncoder();
const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value));

export const defaultShare = {dates:true, lodging:true, budget:false, flights:false, notes:false};
export type ShareOptions = typeof defaultShare;
const legacy = {...defaultShare, notes:true};

function shareSnapshot(value: unknown, warnings: string[], options: ShareOptions) {
  const snapshot = validateTripSnapshot(value, warnings), trip = snapshot.trip;
  delete snapshot.sourceFavoriteId;
  delete snapshot.sourceTripId;
  delete snapshot.sourceRevision;
  delete snapshot.sharedOrigin;
  trip.favorites = [];
  if (!options.dates) trip.startDate = '';
  if (!options.budget) trip.budget = null;
  if (!options.dates || !options.flights) trip.flights = [];
  trip.days = trip.days.map(({rental,flightTiming,...day}) =>
    options.flights && options.dates ? {...day,flightTiming} : day);
  if (!options.lodging && trip.stops.some(s=>s.role==='lodging')) {
    trip.stops = trip.stops.filter(s=>s.role!=='lodging');
    // The previous night's stay can be the next day's starting point.
    snapshot.cache = {};
    if (trip.budget) Object.assign(trip.budget,{room:0,nights:null});
  }
  if (!options.budget) trip.stops = trip.stops.map(({stay,...stop})=>stay?{...stop,carryOver:true}:stop);
  const ids = new Set(trip.stops.map(stop => stop.placeId));
  if (!ids.size) throw new Error('请至少分享一个目的地。');
  for (const key of ['customPlaces', 'onlinePlaces', 'snapshotPlaces'] as const) {
    trip[key] = trip[key].filter(place=>ids.has(place.id)).map(({image,description,...place}) =>
      options.notes ? {...place,description} : place);
  }
  trip.routeViewMode = 'overview';
  trip.activeDayId = trip.days[0].id;
  const clean=validateTripSnapshot(snapshot, warnings);
  // Validation adds trusted catalogue photos. Recipients can resolve these locally.
  for(const place of clean.trip.snapshotPlaces)delete place.image;
  return clean;
}

export function shareDocument(value:TripSnapshot,options:ShareOptions=defaultShare) {
  const snapshot=shareSnapshot(clone(value),[],options);
  const doc={format:'TravelMapShare',version:1,options,snapshot};
  if(encoder.encode(JSON.stringify(doc)).length>MAX_SHARE_BYTES) snapshot.cache={};
  if(encoder.encode(JSON.stringify(doc)).length>MAX_SHARE_BYTES) throw new Error('行程超过 2 MB，请减少备注后重试。');
  return doc;
}

async function pack(doc:ReturnType<typeof shareDocument>) {
  const bytes = encoder.encode(JSON.stringify(doc));
  if (bytes.byteLength > MAX_SHARE_BYTES) return null;
  const compressed = new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
  let binary = '';
  for (const byte of compressed) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

export async function createShareLink(value: TripSnapshot, baseUrl: string, options:ShareOptions=defaultShare, limit=MAX_SHARE_CHARS) {
  if (typeof CompressionStream === 'undefined') throw new Error('当前浏览器不支持生成分享链接，请更新浏览器后重试。');
  const doc=shareDocument(value,options), {snapshot}=doc;
  const base = new URL(baseUrl);
  if (!['https:', 'http:'].includes(base.protocol)) throw new Error('网站地址无效。');
  base.pathname = '/'; base.search = ''; base.hash = '';
  let payload = await pack(doc), recalculatesRoutes = !snapshot.statistics.complete || Object.keys(snapshot.cache).length < Object.keys(value.cache).length;
  if (!payload || payload.length + base.href.length + 9 > limit) {
    snapshot.cache = {}; recalculatesRoutes = true;
    payload = await pack(doc);
  }
  if (!payload || payload.length + base.href.length + 9 > limit) throw new Error('行程内容过多，无法生成可靠的分享链接。请改用行程文件。');
  return {url: `${base.href}${SHARE_PREFIX}v1.${payload}`, recalculatesRoutes};
}

export async function readShareLink(hash: string): Promise<{snapshot: TripSnapshot; warnings: string[]}> {
  if (hash.length > MAX_SHARE_CHARS) throw new Error('分享链接过长，请联系分享者重新生成。');
  if (!hash.startsWith(`${SHARE_PREFIX}v1.`)) throw new Error('分享链接版本不支持，请使用最新版本的网站。');
  if (typeof DecompressionStream === 'undefined') throw new Error('当前浏览器不支持打开分享链接，请更新浏览器后重试。');
  const payload = hash.slice(`${SHARE_PREFIX}v1.`.length);
  if (!payload || !/^[A-Za-z0-9_-]+$/.test(payload)) throw new Error('分享链接不完整，请复制完整链接后重试。');
  let raw: unknown;
  try {
    const binary = atob(payload.replaceAll('-', '+').replaceAll('_', '/'));
    const compressed = Uint8Array.from(binary, c => c.charCodeAt(0));
    const reader = new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
    const chunks: Uint8Array[] = []; let size = 0;
    try {
      while (true) {
        const {value, done} = await reader.read(); if (done) break;
        size += value.byteLength;
        if (size > MAX_SHARE_BYTES) { await reader.cancel(); throw new Error('size'); }
        chunks.push(value);
      }
    } finally { reader.releaseLock(); }
    const bytes = new Uint8Array(size); let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
    raw = JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(bytes));
  } catch { throw new Error('分享链接损坏、被截断或内容超限，请联系分享者重新发送完整链接。'); }
  return readShareDocument(raw);
}

export async function readShareFile(file:File){
  if(file.size>MAX_SHARE_BYTES)throw new Error('行程文件超过 2 MB。');
  let raw:unknown;
  try{raw=JSON.parse(await file.text());}catch{throw new Error('无法读取行程文件，请选择分享时导出的 JSON。');}
  return readShareDocument(raw);
}

async function readShareDocument(raw:unknown) {
  const doc = raw as {format?: string; version?: number; snapshot?: unknown;options?:ShareOptions};
  if (!doc || doc.format !== 'TravelMapShare' || doc.version !== 1) throw new Error('请选择 TravelMap 分享的行程文件或链接。');
  const options=doc.options??legacy;
  if(Object.keys(defaultShare).some(key=>typeof options[key as keyof ShareOptions]!=='boolean'))throw new Error('分享选项不完整。');
  const warnings:string[]=[];
  const snapshot=shareSnapshot(doc.snapshot,warnings,options);
  // A link, QR code and file can encode different road caches for the same trip.
  const {tripId,createdAt}=snapshot.trip;
  const id=tripId==='trip-local'?tripId+':'+createdAt:tripId;
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(id));
  snapshot.trip.tripId = 'shared-'+Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
  if (!snapshot.statistics.complete) warnings.push('部分道路将在打开后重新规划。');
  return {snapshot,warnings};
}
