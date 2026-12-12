import type {Leg} from './replay-track';

type Point={x:number;y:number};

// The map is north-up Mercator. A quadratic defined in the two endpoints' local
// coordinates is the same geographic curve on every frame, at any pan or zoom.
export function drawTrail(ctx:CanvasRenderingContext2D,leg:Leg,a:Point,b:Point,
  width:number,height:number,progress:number,preview:number){
  const dx=b.x-a.x,dy=b.y-a.y,L=Math.hypot(dx,dy);
  if(!L||!Number.isFinite(L))return;
  const bend=leg.crossDay?.09:.055;
  const ux=dx/L,uy=dy/L;
  const cx=width/2-a.x,cy=height/2-a.y;
  const along=cx*ux+cy*uy,across=cy*ux-cx*uy;
  const radius=Math.hypot(width,height)/2+12;
  if(across>radius||across<-bend*L-radius)return;
  // Clip work, never the route itself. The curve's local x is monotone.
  const start=Math.max(0,(along-radius)/L),end=Math.min(1,(along+radius)/L);
  if(end<=start)return;
  ctx.save();
  ctx.transform(ux,uy,-uy,ux,a.x,a.y);
  ctx.lineCap='round';
  const k=4*bend;
  const y=(t:number)=>-L*k*t*(1-t);
  const arc=(u:number)=>(u*Math.sqrt(1+u*u)+Math.asinh(u))/2;
  const skipped=L*(arc(k*(2*start-1))+arc(k))/(2*k);
  const period=leg.crossDay?25:14;
  // Blend adjacent geographic dash scales. Anchoring dash phase to the start of
  // the journey leg prevents the pattern swimming during a long zoom.
  const level=Math.log2(L/period),low=Math.floor(level),fraction=level-low;
  const mix=Math.max(0,Math.min(1,(fraction-.34)/.32));
  function stroke(until:number,opacity:number){
    const t=Math.min(end,until);
    if(t<=start||!opacity)return;
    ctx.beginPath();
    ctx.moveTo(L*start,y(start));
    ctx.quadraticCurveTo(L*(start+t)/2,y(start)+L*k*(2*start-1)*(t-start)/2,L*t,y(t));
    const duty=leg.crossDay?.56:.42;
    for(let i=0;i<=1;i++){
      const amount=i?mix:1-mix;
      if(!amount)continue;
      const size=L/2**(low+i);
      ctx.setLineDash([size*duty,size*(1-duty)]);
      ctx.lineDashOffset=skipped%size;
      ctx.globalAlpha=opacity*amount;
      ctx.lineWidth=5.6;
      ctx.strokeStyle='#fffdf5cb';
      ctx.stroke();
      ctx.lineWidth=3;
      ctx.strokeStyle=leg.color;
      ctx.stroke();
    }
  }
  if(progress<1)stroke(1,preview);
  stroke(progress,.96);
  ctx.restore();
}
