import type { Camera, Coordinate } from '@travelmap/shared-types';
export function assertWgs84(point: Coordinate): asserts point is Coordinate<'WGS84'> {
  if (point.coordinateSystem !== 'WGS84') throw new Error('地图只接受 WGS84 坐标');
  if (!Number.isFinite(point.longitude) || !Number.isFinite(point.latitude) || Math.abs(point.longitude) > 180 || Math.abs(point.latitude) > 90) throw new Error('经纬度超出有效范围');
}
// Approximate viewport centers, NOT POI coordinates or provincial boundary data.
export const regions = [
  {id: 'southwest', name: '川滇藏', subtitle: '雪山、峡谷与远方', center: [98.5, 29.8], zoom: 5.3},
  {id: 'yunnan', name: '云南', subtitle: '沿着山野，走进滇西', center: [100.5, 26.2], zoom: 6.5},
  {id: 'sichuan', name: '四川', subtitle: '从成都出发，向川西', center: [102.4, 30.5], zoom: 6.2},
  {id: 'tibet', name: '西藏', subtitle: '向着辽阔的高原', center: [90.5, 30.5], zoom: 5.5},
  {id: 'qinghai', name: '青海', subtitle: '山川与湖泊之间', center: [97.5, 35.5], zoom: 5.8},
  {id: 'guizhou', name: '贵州', subtitle: '探索西南的绿意', center: [106.8, 26.8], zoom: 7},
  {id: 'chongqing', name: '重庆', subtitle: '遇见山城', center: [107.5, 29.8], zoom: 7},
] as const;
export function regionCamera(id: string): Camera {
  const r = regions.find(r => r.id === id) ?? regions[0];
  return {center: {longitude: r.center[0], latitude: r.center[1], coordinateSystem: 'WGS84'}, zoom: r.zoom, bearing: 0, pitch: 0};
}
