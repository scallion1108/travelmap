import type {TripSnapshot} from '../stores/route-library-store';
import {validateTripSnapshot} from './backup-format';
import {SHARE_PREFIX} from './share-url';

// The fragment stays in the browser. No server database or temporary disk is needed.
export const MAX_SHARE_CHARS = 48000;
export const MAX_SHARE_BYTES = 2 * 1024 * 1024;
const encoder = new TextEncoder();
const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value));

function shareSnapshot(value: unknown, warnings: string[]): TripSnapshot {
  const snapshot = validateTripSnapshot(value, warnings), trip = snapshot.trip;
  const ids = new Set(trip.stops.map(stop => stop.placeId));
  if (!ids.size) throw new Error('请先在行程中添加目的地，再生成分享链接。');
  trip.favorites = [];
  trip.budget = null;
  trip.stops=trip.stops.map(({stay,...stop})=>stop);
  trip.flights = []; // Keep flight details and prices private.
  trip.days=trip.days.map(({flightTiming,rental,...day})=>day);
  for (const key of ['customPlaces', 'onlinePlaces', 'snapshotPlaces'] as const) {
    trip[key] = trip[key].filter(place => ids.has(place.id)).map(place => {
      // Shared documents must not cause arbitrary third-party image requests.
      const {image: _image, ...rest} = place;
      return rest;
    });
  }
  trip.routeViewMode = 'overview';
  trip.activeDayId = trip.days[0].id;
  return snapshot;
}

async function pack(snapshot: TripSnapshot) {
  const bytes = encoder.encode(JSON.stringify({format: 'TravelMapShare', version: 1, snapshot}));
  if (bytes.byteLength > MAX_SHARE_BYTES) return null;
  const compressed = new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
  let binary = '';
  for (const byte of compressed) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

export async function createShareLink(value: TripSnapshot, baseUrl: string) {
  if (typeof CompressionStream === 'undefined') throw new Error('当前浏览器不支持生成分享链接，请更新浏览器后重试。');
  const warnings: string[] = [], snapshot = shareSnapshot(clone(value), warnings);
  const base = new URL(baseUrl);
  if (!['https:', 'http:'].includes(base.protocol)) throw new Error('网站地址无效。');
  base.pathname = '/'; base.search = ''; base.hash = '';
  let payload = await pack(snapshot), recalculatesRoutes = warnings.length > 0 || !snapshot.statistics.complete;
  if (!payload || payload.length + base.href.length + 9 > MAX_SHARE_CHARS) {
    snapshot.cache = {}; recalculatesRoutes = true;
    payload = await pack(snapshot);
  }
  if (!payload || payload.length + base.href.length + 9 > MAX_SHARE_CHARS) throw new Error('行程内容过多，无法生成可靠的分享链接。请减少地点备注或拆分行程后重试。');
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
  const document = raw as {format?: string; version?: number; snapshot?: unknown};
  if (!document || document.format !== 'TravelMapShare' || document.version !== 1) throw new Error('这不是受支持的 TravelMap 行程链接。');
  const warnings: string[] = [], snapshot = shareSnapshot(document.snapshot, warnings);
  // Shared trip IDs must not collide with a recipient's local plan or favorites.
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(payload));
  snapshot.trip.tripId = `shared-${Array.from(new Uint8Array(digest)).map(n => n.toString(16).padStart(2, '0')).join('')}`;
  if (!snapshot.statistics.complete) warnings.push('部分道路将根据目的地重新计算，结果以当前路线服务为准。');
  return {snapshot, warnings};
}
