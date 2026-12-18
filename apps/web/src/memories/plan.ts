import type {TripSnapshot} from '../stores/route-library-store';
import {tripPlaces} from '../services/trip-catalog';
import {stopsForDay} from '../services/trip-days';
import {colors,readAlbum,type Album,type MemoryRoute} from './model';

// Only copy the itinerary and a display geometry. Bookings, fares and notes stay in planning.
export function memoryRoute({trip,cache}:TripSnapshot):MemoryRoute{
  const places=new Map(tripPlaces(trip).map(v=>[v.id,v]));
  const stops=trip.days.flatMap((day,i)=>stopsForDay(trip.stops,day.id).map(({placeId})=>{
    const place=places.get(placeId);
    if(!place)throw new Error('计划中有地点缺少位置信息，请先检查行程。');
    return {day:i+1,placeId,name:place.name,coordinate:{...place.coordinate}};
  }));
  const segments=trip.days.flatMap(day=>cache[day.id]?.route.segments.filter(s=>s.status==='ready'&&s.geometry.length>1)??[]);
  const limit=Math.max(2,Math.min(2000,Math.floor(20000/Math.max(1,segments.length))));
  const roads=segments.map(({geometry})=>{
    const n=Math.min(limit,geometry.length);
    return Array.from({length:n},(_,i)=>structuredClone(geometry[Math.round(i*(geometry.length-1)/(n-1))]));
  });
  return {days:trip.days.length,stops,roads};
}

export function planAlbum(snapshot:TripSnapshot,name:string,albums:Album[]){
  if(!snapshot.sourceFavoriteId)throw new Error('请先将路线草稿加入旅行计划。');
  const {trip,endDate}=snapshot,route=memoryRoute(snapshot);
  const existing=albums.find(a=>a.route&&a.linkedTripId===trip.tripId&&a.startDate===trip.startDate&&
    a.route.days===route.days&&JSON.stringify(a.route.stops)===JSON.stringify(route.stops));
  if(existing)return existing;
  const now=new Date().toISOString();
  return readAlbum({id:crypto.randomUUID(),name,description:'',coverPhotoId:null,linkedTripId:trip.tripId,
    startDate:trip.startDate,endDate,route,color:colors[albums.length%colors.length],sameDayLines:true,
    crossDayLines:false,sort:'time',createdAt:now,updatedAt:now});
}
