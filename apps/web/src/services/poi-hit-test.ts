export interface HitCandidate<T> {key:string;center:{x:number;y:number};width:number;height:number;selected:boolean;value:T}
/** All measurements are CSS pixels, independent of zoom and devicePixelRatio. */
export const HIT_PADDING=8;
export function pickHit<T>(point:{x:number;y:number},candidates:HitCandidate<T>[]):T|undefined {
  const ranked=candidates.map(c=>{
    const dx=Math.abs(point.x-c.center.x),dy=Math.abs(point.y-c.center.y);
    const halfWidth=c.width/2,halfHeight=c.height/2;
    const inside=dx<=halfWidth&&dy<=halfHeight;
    const eligible=dx<=Math.max(28,halfWidth+HIT_PADDING)&&dy<=Math.max(22,halfHeight+HIT_PADDING);
    const edgeDistance=Math.hypot(Math.max(0,dx-halfWidth),Math.max(0,dy-halfHeight));
    const centerDistance=Math.hypot(dx/halfWidth,dy/halfHeight);
    return {c,inside,eligible,edgeDistance,centerDistance};
  }).filter(r=>r.eligible);
  ranked.sort((a,b)=>Number(b.inside)-Number(a.inside) || (a.inside&&b.inside?Number(b.c.selected)-Number(a.c.selected):0) || a.edgeDistance-b.edgeDistance || a.centerDistance-b.centerDistance || a.c.key.localeCompare(b.c.key));
  return ranked[0]?.c.value;
}
