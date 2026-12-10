import type { FeatureCollection, MultiPolygon, Polygon } from 'geojson';
import data from '../../../../data/geojson/southwest-admin1.json';

export type BoundaryProperties = {regionId: string; name: string; shapeID: string};
export type RegionBoundaries = FeatureCollection<Polygon | MultiPolygon, BoundaryProperties>;
const boundaries = data as RegionBoundaries;
export function getRegionBoundaries(regionId: string): RegionBoundaries {
  const ids = regionId === 'southwest' ? ['sichuan', 'yunnan', 'tibet'] : [regionId];
  return {type:'FeatureCollection',features:boundaries.features.filter(f => ids.includes(f.properties.regionId))};
}
export function boundaryBounds(collection: RegionBoundaries): [[number, number], [number, number]] | null {
  let west = Infinity, south = Infinity, east = -Infinity, north = -Infinity;
  for (const feature of collection.features) {
    const polygons = feature.geometry.type === 'Polygon' ? [feature.geometry.coordinates] : feature.geometry.coordinates;
    for (const polygon of polygons) for (const ring of polygon) for (const [lng, lat] of ring) {
      west = Math.min(west, lng); south = Math.min(south, lat); east = Math.max(east, lng); north = Math.max(north, lat);
    }
  }
  return Number.isFinite(west) ? [[west, south], [east, north]] : null;
}
