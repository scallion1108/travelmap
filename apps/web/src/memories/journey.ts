import type {MemoryView} from './memory-view';
import type {Photo} from './model';

// Keep breaks, album order and the user's same-day / overnight choices intact.
export function playedLines(lines:MemoryView['lines'],seen:Set<string>){
  const result:MemoryView['lines']=[];
  for(const line of lines){
    const {photoIds}=line.properties;
    let start=0;
    for(let i=0;i<=photoIds.length;i++){
      if(i<photoIds.length&&seen.has(photoIds[i]))continue;
      if(i-start>=2)result.push({
        ...line,properties:{...line.properties,photoIds:photoIds.slice(start,i)},
        geometry:{...line.geometry,coordinates:line.geometry.coordinates.slice(start,i)}
      });
      start=i+1;
    }
  }
  return result;
}

// Fit a schematic Mercator projection into the cover without stretching the track.
export function coverProjection(photos:Photo[]){
  const points=new Map<string,[number,number]>();
  let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity;
  for(const {id,coordinate:c} of photos){
    if(!c)continue;
    const lat=Math.max(-85,Math.min(85,c.latitude))*Math.PI/180;
    const x=c.longitude*Math.PI/180,y=-Math.asinh(Math.tan(lat));
    points.set(id,[x,y]);
    minX=Math.min(x,minX);maxX=Math.max(x,maxX);
    minY=Math.min(y,minY);maxY=Math.max(y,maxY);
  }
  if(points.size<2||(maxX===minX&&maxY===minY))return null;
  const scale=Math.min(224/(maxX-minX),112/(maxY-minY));
  for(const [id,[x,y]] of points){
    points.set(id,[160+(x-(minX+maxX)/2)*scale,88+(y-(minY+maxY)/2)*scale]);
  }
  return points;
}
