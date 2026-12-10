import { describe, expect, it } from 'vitest';
import { assertWgs84, regionCamera, regions } from '../packages/geo-utils/src';
describe('map coordinate boundary', () => {
  it('rejects incompatible coordinate systems rather than silently plotting them', () => {
    for (const coordinateSystem of ['GCJ-02','BD-09'] as const) expect(() => assertWgs84({longitude:100,latitude:30,coordinateSystem})).toThrow('WGS84');
  });
  it('rejects malformed and out-of-range values', () => {
    for (const [longitude,latitude] of [[NaN,20],[100,Infinity],[181,30],[100,-91]]) expect(() => assertWgs84({longitude,latitude,coordinateSystem:'WGS84'})).toThrow();
  });
  it('accepts valid global coordinates and all viewport presets', () => {
    expect(() => assertWgs84({longitude:-180,latitude:90,coordinateSystem:'WGS84'})).not.toThrow();
    regions.forEach(r => expect(() => assertWgs84(regionCamera(r.id).center)).not.toThrow());
    expect(regionCamera('unknown')).toEqual(regionCamera('southwest'));
  });
});
