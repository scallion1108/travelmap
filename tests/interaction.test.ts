import { describe, expect, it } from 'vitest';
import { pickHit } from '../apps/web/src/services/poi-hit-test';
import { destinationDisplays } from '../apps/web/src/services/destination-display';
import { seedPlaces } from '../apps/web/src/services/places';
import type { Place, PlanStop } from '../packages/shared-types/src';
const candidate=(key:string,x=0,selected=false)=>({key,center:{x,y:0},width:100,height:36,selected,value:key});
describe('CSS pixel hit regions',()=>{
  it('accepts center, label edge, icon and transparent 8px margin without enlarging visuals',()=>{
    for(const [x,y] of [[0,0],[49,0],[-33,0],[57,0],[0,25],[-55,-24]])expect(pickHit({x,y},[candidate('A')])).toBe('A');
    expect(pickHit({x:59,y:0},[candidate('A')])).toBeUndefined();
    expect(pickHit({x:0,y:27},[candidate('A')])).toBeUndefined();
  });
  it('ensures minimum 56 by 44 and follows long labels',()=>{
    expect(pickHit({x:27,y:21},[{...candidate('short'),width:30,height:20}])).toBe('short');
    expect(pickHit({x:157,y:0},[{...candidate('long'),width:300}])).toBe('long');
  });
  it('prefers a visible body over another halo and resolves overlap deterministically',()=>{
    const a=candidate('A',0,true),b=candidate('B',90);
    expect(pickHit({x:57,y:0},[a,b])).toBe('B');
    expect(pickHit({x:45,y:0},[a,b])).toBe('A');
    const left=candidate('a',0),right=candidate('b',116);
    expect(pickHit({x:58,y:0},[left,right])).toBe(pickHit({x:58,y:0},[right,left]));
    expect(pickHit({x:80,y:0},[left,right])).toBe('b');
  });
});
const custom=(id:string):Place=>({...seedPlaces[0],id,source:'user',sourceId:id});
describe('stable IDs and independent day-specific display codes',()=>{
  const places=[seedPlaces[0],seedPlaces[1],custom('custom-a'),custom('custom-b')];
  const stops:PlanStop[]=[{placeId:places[0].id,role:'visit'},{placeId:'custom-a',role:'lodging'},{placeId:places[1].id,role:'visit'},{placeId:'custom-b',role:'waypoint'}];
  it('numbers scenic and all custom purposes independently',()=>{const rows=destinationDisplays(stops,places);expect(rows.map(d=>d.displayCode)).toEqual(['S1','C1','S2','C2']);expect(rows[1].sourceType).toBe('accommodation');expect(rows[3].sourceType).toBe('waypoint');expect(rows[1].origin).toBe('custom');});
  it('renumbers after deletion and reorder, leaving stable IDs untouched',()=>{
    expect(destinationDisplays(stops.slice(1),places).map(d=>d.displayCode)).toEqual(['C1','S1','C2']);
    const reordered=[stops[3],stops[2],stops[1],stops[0]];
    const result=destinationDisplays(reordered,places);
    expect(result.map(d=>d.id)).toEqual(reordered.map(s=>s.placeId));expect(result.map(d=>d.displayCode)).toEqual(['C1','S1','C2','S2']);
  });
  it('resets each day and reclassifies only on an explicit origin change',()=>{
    const days=[...stops,{placeId:'custom-b',role:'waypoint' as const,dayId:'day-2'},{placeId:places[1].id,role:'visit' as const,dayId:'day-2'}];
    expect(destinationDisplays(days,places,'day-2').map(d=>d.displayCode)).toEqual(['C1','S1']);
    const changed=places.map(p=>p.id==='custom-a'?{...p,source:'catalog'}:p);
    expect(destinationDisplays(stops,changed).map(d=>d.displayCode)).toEqual(['S1','S2','S3','C1']);
  });
});
