import type { Place, PlanStop, PlaceOrigin } from '@travelmap/shared-types';
export const DEFAULT_DAY = 'day-1';
// Origin and purpose are orthogonal: manually picked accommodation is still C.
export function placeOrigin(place: Place): PlaceOrigin { return place.source === 'user' ? 'custom' : 'scenic'; }
export function destinationDisplays(stops: PlanStop[], places: Place[], dayId=DEFAULT_DAY) {
  let scenic=0,custom=0;
  const lookup=new Map(places.map(p=>[p.id,p]));
  return stops.filter(s=>(s.dayId??DEFAULT_DAY)===dayId).flatMap((stop,order)=>{
    const place=lookup.get(stop.placeId);if(!place)return [];
    const origin=placeOrigin(place),displayCode=origin==='custom'?`C${++custom}`:`S${++scenic}`;
    return [{...stop,id:place.id,place,dayId,order,displayCode,origin,isTemporary:false as const,
      poiId:origin==='scenic'?place.id:undefined,
      sourceType:stop.role==='lodging'?'accommodation':stop.role==='waypoint'?'waypoint':origin}];
  });
}
