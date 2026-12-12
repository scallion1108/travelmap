import type {Photo, Position} from './model';

export const OVERVIEW_MS=2500;
export const ENDING_MS=3000;
export const STACK_RADIUS=50;

export function distance(a:Position,b:Position){
  const rad=Math.PI/180;
  const h=Math.sin((b.latitude-a.latitude)*rad/2)**2+
    Math.cos(a.latitude*rad)*Math.cos(b.latitude*rad)*Math.sin((b.longitude-a.longitude)*rad/2)**2;
  return 12742000*Math.asin(Math.min(1,Math.sqrt(h)));
}

export function dwell(count:number){
  const stops=[[10,5000],[30,4000],[60,3000],[100,2500],[140,2000]];
  for(let i=1;i<stops.length;i++){
    const [a,ms]=stops[i-1],[b,next]=stops[i];
    if(count<=b)return Math.round(ms+(next-ms)*Math.max(0,count-a)/(b-a));
  }
  return 2000;
}

export function cameraMotion(meters:number){
  if(meters<=STACK_RADIUS)return {ms:0,power:2};
  if(meters<2000)return {ms:800+400*meters/2000,power:2};
  if(meters<30000)return {ms:1200+800*(meters-2000)/28000,power:3};
  return {ms:2000+1000*Math.min(1,Math.log10(meters/30000)/1.5),power:3};
}

export function ease(t:number,power:number){
  return t<.5?(2*t)**power/2:1-(2*(1-t))**power/2;
}

// Calibrated for a desktop stage about 1.85 times as wide as it is high.
// Wider windows give the map more space without changing the image aspect ratio.
export function photoShare(ratio:number,stageAspect:number){
  const stops=[[9/16,.34],[2/3,.4],[.8,.45],[1,.52],[4/3,.6],[1.5,.65],[16/9,.7],[21/9,.75]];
  const r=Math.max(stops[0][0],Math.min(21/9,ratio));
  const i=stops.findIndex(([value],i)=>i>0&&value>=r);
  const [a,x]=stops[i-1],[b,y]=stops[i];
  const ideal=x+(y-x)*(r-a)/(b-a);
  return Math.min(.75,Math.max(.30,ideal*(1.85/stageAspect)**.58));
}

// Anchor each run to its first photo. A slow walk must not turn into a single stack.
export function storyboard(photos:Photo[]){
  const base=dwell(photos.length);
  let group=0,previous:Position|null=null;
  const frames=photos.map((photo,i)=>{
    const here=photo.coordinate,origin=photos[group].coordinate;
    if(!here||!origin||distance(here,origin)>STACK_RADIUS)group=i;
    const meters=here&&previous?distance(here,previous):0;
    const motion=!here||group<i?{ms:0,power:2}:previous?cameraMotion(meters):{ms:1500,power:3};
    if(here&&group===i)previous=here;
    return {group,motion,hold:base,stack:false,ratio:photo.width/photo.height};
  });
  // Use one geometric mean across the entire burst, even when seeking into it.
  for(let start=0;start<frames.length;){
    let end=start,total=0;
    while(frames[end]?.group===start)total+=Math.log(frames[end++].ratio);
    const ratio=Math.exp(total/(end-start));
    for(let i=start;i<end;i++)frames[i].ratio=ratio;
    start=end;
  }
  frames.forEach((frame,i)=>{
    const more=frames[i+1]?.group===frame.group;
    frame.stack=more||frame.group<i;
    if(frame.group<i)frame.hold=Math.round(1000+(base-2000)/6)+(more?0:650);
  });
  return frames;
}
export type Shot=ReturnType<typeof storyboard>[number];

export const speeds=[{label:'慢',rate:1.5},{label:'中',rate:2},{label:'快',rate:3}] as const;
export type ReplayRate=typeof speeds[number]['rate'];

// Keep animation time in real milliseconds and dwell time in original 1x milliseconds.
// A burst's 550 ms entry animation is already included in its original hold.
export function replayTiming(shots:Shot[],index:number){
  const shot=shots[index];
  if(!shot)return {fixed:index<0?OVERVIEW_MS:ENDING_MS,hold:0};
  if(shot.group===index)return {fixed:Math.max(1200,shot.motion.ms),hold:shot.hold};
  return {fixed:550,hold:shot.hold-550};
}

export function remainingTiming(time:ReturnType<typeof replayTiming>,elapsed:number,rate:ReplayRate){
  return {
    fixed:Math.max(0,time.fixed-elapsed),
    hold:Math.max(0,time.hold-Math.max(0,elapsed-time.fixed)*rate)
  };
}

// A seeded variation keeps repeated screenings consistent and avoids a rigid grid.
export function pose(photo:Photo,slot:number){
  const positions=[[0,0,-2],[6,-5,5],[-6,5,-4],[-6,-5,3],[6,5,-5],[0,0,1]];
  const [x,y,angle]=positions[slot%positions.length];
  let seed=0;
  for(const c of photo.id)seed=(Math.imul(seed,31)+c.charCodeAt(0))>>>0;
  const jitter=(shift:number)=>((seed>>>shift)&255)/255-.5;
  const portrait=photo.height>photo.width;
  return {x:x*(portrait?1.22:1)+jitter(0)*2,y:y*(portrait?.8:1)+jitter(8)*2,angle:angle+jitter(16)*1.4};
}
