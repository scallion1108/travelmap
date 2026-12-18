import type {Saved} from '../stores/places-store';
import type {FavoriteRoute,TripSnapshot} from '../stores/route-library-store';
import {dayColor,stopDay,stopsForDay} from './trip-days';

// Keep v1 records readable. Their "favorite" ID identifies a saved version slot,
// while the original editable trip ID survives deletion and re-saving.
export function belongsTo(plan:TripSnapshot,draft:FavoriteRoute){
  return plan.sourceTripId?plan.sourceTripId===draft.tripId:plan.sourceFavoriteId===draft.id;
}

export function hasJourney(t:Saved){
  return !!(t.stops.length||t.days.length>1||t.startDate||t.flights.length||t.budget||
    t.days.some(d=>d.rental||d.flightTiming)||t.tripName!=='我的旅行计划'||
    (t.tripId!=='trip-local'&&!t.tripId.startsWith('initial-')));
}

export function isEmptyWorkspace(t:Saved){
  return !hasJourney(t)&&!t.customPlaces.length&&!t.onlinePlaces.length&&!t.snapshotPlaces.length&&t.region==='southwest';
}

// A map pan, day selection, favorite place or refreshed road cache is not a draft edit.
export function contentKey(t:Saved,strategy:string){
  const ids=new Set(t.stops.map(s=>s.placeId));
  const places=[...t.customPlaces,...t.onlinePlaces].filter(p=>ids.has(p.id))
    .map(p=>[p.id,p.name,p.address,p.coordinate,p.description]).sort((a,b)=>String(a[0]).localeCompare(String(b[0])));
  // Deserialization fills in defaults and may change property insertion order.
  const days=t.days.map((d,i)=>[d.id,dayColor(d,i),d.flightTiming,d.rental]);
  const stops=t.stops.map(s=>[s.placeId,s.role,stopDay(s),!!s.carryOver,s.stay,s.visitMinutes]);
  return JSON.stringify([t.tripName,t.startDate,t.region,t.travelMode,days,stops,t.flights,t.budget,places,strategy]);
}
export const sameContent=(a:TripSnapshot,b:TripSnapshot)=>contentKey(a.trip,a.strategy)===contentKey(b.trip,b.strategy);

export function revisionOf(draft:FavoriteRoute){
  return draft.snapshot.trip.updatedAt||draft.favoritedAt;
}
export function planNeedsUpdate(plan:TripSnapshot,draft:FavoriteRoute){
  return (plan.sourceRevision!==revisionOf(draft))&&!sameContent(plan,draft.snapshot);
}

export function linkLegacy(plan:TripSnapshot,drafts:FavoriteRoute[]):TripSnapshot{
  if(!plan.sourceFavoriteId||plan.sourceTripId)return plan;
  const draft=drafts.find(d=>d.id===plan.sourceFavoriteId);
  if(!draft)return plan;
  return {...plan,sourceTripId:draft.tripId,sourceRevision:sameContent(plan,draft.snapshot)?revisionOf(draft):undefined};
}

// Suggest a review only. Identical destinations can belong to different trips.
export function similarRoute(a:Saved,b:Saved){
  if(!a.stops.length||!b.stops.length)return false;
  const ids=(t:Saved)=>t.days.flatMap(d=>stopsForDay(t.stops,d.id).map(s=>s.placeId));
  const left=ids(a),right=ids(b);
  if(left.join('|')===right.join('|'))return true;
  const shared=left.filter(id=>right.includes(id)).length;
  return shared>=2&&shared>=.7*Math.max(left.length,right.length);
}
