import { describe, expect, it } from 'vitest';
import { boundaryBounds, getRegionBoundaries } from '../apps/web/src/services/region-boundaries';
describe('bundled administrative boundary data', () => {
  it('resolves each supported region to its unique real source feature', () => {
    for (const id of ['yunnan','sichuan','tibet','qinghai','guizhou','chongqing']) {
      const data = getRegionBoundaries(id);
      expect(data.features).toHaveLength(1);
      expect(data.features[0].properties.regionId).toBe(id);
      expect(data.features[0].properties.shapeID).toBeTruthy();
      for (const [lng,lat] of boundaryBounds(data)!) {expect(lng).toBeGreaterThan(70);expect(lng).toBeLessThan(115);expect(lat).toBeGreaterThan(20);expect(lat).toBeLessThan(40);}
      const geometry = data.features[0].geometry;
      const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
      for (const polygon of polygons) for (const ring of polygon) {expect(ring.length).toBeGreaterThan(3);expect(ring[0]).toEqual(ring.at(-1));}
    }
  });
  it('groups only Sichuan, Yunnan and Tibet and bounds all three', () => {
    const data = getRegionBoundaries('southwest');
    expect(data.features.map(f=>f.properties.regionId).sort()).toEqual(['sichuan','tibet','yunnan']);
    const [min,max] = boundaryBounds(data)!;
    for (const f of data.features) {
      const [a,b] = boundaryBounds({type:'FeatureCollection',features:[f]})!;
      expect(min[0]).toBeLessThanOrEqual(a[0]);expect(min[1]).toBeLessThanOrEqual(a[1]);expect(max[0]).toBeGreaterThanOrEqual(b[0]);expect(max[1]).toBeGreaterThanOrEqual(b[1]);
    }
  });
  it('does not invent a boundary for unknown regions', () => {expect(getRegionBoundaries('unknown').features).toEqual([]);expect(boundaryBounds(getRegionBoundaries('unknown'))).toBeNull();});
});
