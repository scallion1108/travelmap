import type {MemoryView} from './memory-view';
import {albumPhotos,type MemoryData,type Position} from './model';
import {distance,STACK_RADIUS,type Shot} from './storyboard';

export type Stop={position:Position;indices:number[]};
export type Leg={from:number;to:number;end:number;crossDay:boolean;color:string};
export type Track=ReturnType<typeof replayTrack>;

// Replay follows the filtered timeline, not the ordinary map's visibility switches.
// A manual break also applies when the photo carrying it is filtered out.
export function replayTrack(data:MemoryData,view:MemoryView,shots:Shot[]){
  const {album,timeline,active}=view;
  const breaks=new Set<string>();
  if(album){
    let cut=false;
    for(const {photo,membership} of albumPhotos(data,album.id)){
      if(membership.breakBefore||!active.has(photo.id)&&photo.coordinate)cut=true;
      if(cut&&active.has(photo.id)&&photo.coordinate){breaks.add(photo.id);cut=false;}
    }
  }
  const stops:Stop[]=[],legs:Leg[]=[],at:number[]=[];
  const locations=new Map<string,number>();
  let previous=-1;
  timeline.forEach((photo,i)=>{
    if(breaks.has(photo.id))previous=-1;
    const position=photo.coordinate;
    if(!position){at.push(-1);return;}
    // Keep a burst on one pin. Revisiting its exact position reuses that pin.
    const key=position.longitude+','+position.latitude;
    let id=shots[i].group<i?at[shots[i].group]:locations.get(key);
    if(id===undefined&&previous>=0&&distance(stops[at[previous]].position,position)<=STACK_RADIUS)id=at[previous];
    if(id===undefined){
      id=stops.length;
      stops.push({position,indices:[]});
    }
    locations.set(key,id);
    stops[id].indices.push(i);
    at.push(id);
    if(previous>=0&&at[previous]!==id){
      const day=photo.capturedAt.slice(0,10),before=timeline[previous].capturedAt.slice(0,10);
      const crossDay=!!day&&!!before&&day!==before;
      legs.push({from:at[previous],to:id,end:i,crossDay,color:crossDay?'#c65a28':album?.color??'#257963'});
    }
    previous=i;
  });
  return {stops,legs,at};
}
