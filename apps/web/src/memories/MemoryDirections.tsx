import {useLayoutEffect,useRef} from 'react';
import type {Map as GLMap} from 'maplibre-gl';
import type {MemoryView} from './memory-view';

type Point={x:number;y:number};
type Style=MemoryView['lines'][number]['properties'];

// Draw in local screen coordinates so pen width, dashes and curls stay readable
// at every zoom. MapLibre still owns both geographic endpoints.
function drawLeg(ctx:CanvasRenderingContext2D,a:Point,b:Point,style:Style,w:number,h:number){
  const dx=b.x-a.x,dy=b.y-a.y,length=Math.hypot(dx,dy);
  if(!Number.isFinite(length)||length<60)return 0;
  const {crossDay,color,width,opacity}=style;
  const ux=dx/length,uy=dy/length;
  // Project the viewport onto the leg, avoiding offscreen work on long spans.
  const cx=w/2-a.x,cy=h/2-a.y;
  if(Math.abs(cy*ux-cx*uy)>(Math.abs(uy)*w+Math.abs(ux)*h)/2+96)return 0;
  const center=cx*ux+cy*uy,radius=(Math.abs(ux)*w+Math.abs(uy)*h)/2+96;
  const start=Math.max(0,center-radius),end=Math.min(length,center+radius);
  if(end<=start)return 0;
  ctx.save();
  ctx.translate(a.x,a.y);
  ctx.rotate(Math.atan2(dy,dx));
  ctx.lineJoin=ctx.lineCap='round';
  const bend=Math.min(36,length*.105);
  const curl=crossDay?Math.min(1,Math.max(0,(length-180)/140)):0;
  const middle=length*.56;
  function point(s:number){
    const t=s/length,angle=t*Math.PI;
    // A short loop on long overnight hops. Ease into it as the map zooms in.
    const k=Math.min(1,Math.max(-1,(s-middle)/56));
    const loop=curl*(1-k*k)**2;
    const x=s-loop*32*Math.sin(k*Math.PI*1.65);
    const y=-bend*Math.sin(angle)*(1+.62*Math.cos(angle*2.7))
      +loop*42*Math.cos(k*Math.PI*1.5)
      +.68*Math.sin(s*.102)+.34*Math.cos(s*.228)+.16*Math.sin(s*.61);
    return {x,y};
  }
  const track=new Path2D(),echo=new Path2D(),pressure=new Path2D();
  // Sample the visible portion only. Anchoring the sample grid to the photo
  // keeps the ink steady when the map pans.
  let distance=0,prev:Point|undefined;
  const step=opacity<.5?6:2;
  for(let s=Math.floor(start/step)*step;s<end+step;s+=step){
    const p=point(Math.min(s,end));
    if(prev)distance+=Math.hypot(p.x-prev.x,p.y-prev.y);
    const down=!crossDay||distance%49<14||(distance%49>24&&distance%49<37);
    const op=down?'lineTo':'moveTo';
    track[op](p.x,p.y);
    echo[op](p.x,p.y+width*.63+.65*Math.sin(s*.13));
    pressure[op](p.x,p.y+.63*Math.cos(s*.088)+.38*Math.sin(s*.041));
    prev=p;
  }
  function stroke(path:Path2D,paint:string,size:number,alpha=1){
    ctx.globalAlpha=opacity*alpha;
    ctx.lineWidth=size;
    ctx.strokeStyle=paint;
    ctx.stroke(path);
  }
  stroke(track,'#fffefa',width+3,.84);
  stroke(track,color,width*.84);
  stroke(pressure,color,width*.86,.8);
  if(opacity>.5)stroke(echo,color,.85,.5);

  let arrows=0;
  if(length>=106&&opacity>.5){
    const steps=Math.ceil(length/320),stride=length/steps;
    const phase=curl?Math.max(.28,58/stride):.5;
    for(let i=Math.max(0,Math.floor(start/stride));i<steps&&i*stride<=end;i++){
      const s=(i+phase)*stride;
      if(s>end||curl&&Math.abs(s-middle)<51)continue;
      const p=point(s),before=point(s-4),after=point(s+4);
      const x=a.x+ux*p.x-uy*p.y,y=a.y+uy*p.x+ux*p.y;
      if(x<0||x>w||y<0||y>h)continue;
      ctx.save();
      ctx.translate(p.x,p.y);
      ctx.rotate(Math.atan2(after.y-before.y,after.x-before.x));
      const arrow=new Path2D('M-8 -9 Q-3 -3 9 0 Q-1 2 -8 9 M-7 -8 Q0 -2 8 0');
      stroke(arrow,'#fffefa',7);
      stroke(arrow,color,3.4);
      ctx.restore();
      arrows++;
    }
  }
  ctx.restore();
  return arrows;
}

export function MemoryDirections({map,lines}:{map:GLMap;lines:MemoryView['lines']}){
  const canvas=useRef<HTMLCanvasElement>(null);
  useLayoutEffect(()=>{
    const el=canvas.current!,ctx=el.getContext('2d')!;
    function draw(){
      const w=el.clientWidth,h=el.clientHeight,scale=window.devicePixelRatio;
      if(!w||!h)return;
      if(el.width!==Math.round(w*scale)||el.height!==Math.round(h*scale)){
        el.width=Math.round(w*scale);el.height=Math.round(h*scale);
      }
      ctx.setTransform(scale,0,0,scale,0,0);
      ctx.clearRect(0,0,w,h);
      let count=0;
      for(const {geometry,properties} of lines){
        const points=geometry.coordinates.map(p=>map.project([p[0],p[1]]));
        for(let i=1;i<points.length;i++){
          count+=drawLeg(ctx,points[i-1],points[i],properties,w,h);
        }
      }
      el.dataset.count=String(count);
    }
    draw();
    map.on('move',draw);
    map.on('resize',draw);
    return ()=>{map.off('move',draw);map.off('resize',draw);};
  },[map,lines]);
  return <canvas ref={canvas} className="memory-directions" aria-hidden="true"/>;
}
