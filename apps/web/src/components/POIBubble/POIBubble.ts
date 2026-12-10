import { categories } from '../../services/places';
import type { Place } from '@travelmap/shared-types';
import { placeOrigin } from '../../services/destination-display';
/** Rasterize labels once into the WebGL sprite atlas; never create a DOM marker per POI. */
export function POIBubble(place: Place, code = '', selected = false, favorite=false): ImageData {
  const label=place.name+(favorite?' ★':'');
  const canvas=document.createElement('canvas'), ctx=canvas.getContext('2d')!;
  ctx.font='600 13px "Microsoft YaHei", sans-serif';
  ctx.font=`bold ${code.length>3?10:12}px "Segoe UI", sans-serif`;
  const badgeWidth=code?Math.max(30,Math.ceil(ctx.measureText(code).width)+12):0;
  const labelOffset=code?badgeWidth+15:33;
  ctx.font='600 13px "Microsoft YaHei", sans-serif';
  const width=Math.ceil(ctx.measureText(label).width)+labelOffset+16, height=36;
  const color=placeOrigin(place)==='custom'?'#d87826':'#2874d6';
  canvas.width=width*2;canvas.height=height*2;ctx.scale(2,2);
  ctx.fillStyle=selected?color:'#fff';ctx.strokeStyle=selected||code?color:'#d9e3dc';ctx.lineWidth=1.2;
  ctx.beginPath();ctx.roundRect(1,1,width-2,height-2,17);ctx.fill();ctx.stroke();
  if(code){ctx.fillStyle=color;ctx.beginPath();ctx.roundRect(6,3,badgeWidth,30,15);ctx.fill();if(selected){ctx.strokeStyle='#ffffff70';ctx.stroke();}}
  ctx.fillStyle=code||selected?'#fff':placeOrigin(place)==='custom'?color:categories[place.category].color;
  ctx.font=`bold ${code.length>3?10:12}px "Segoe UI", sans-serif`;ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(code||categories[place.category].icon,code?6+badgeWidth/2:18,18);
  ctx.textAlign='left';ctx.font='600 13px "Microsoft YaHei", sans-serif';ctx.fillStyle=selected?'#fff':'#33463b';ctx.fillText(label,labelOffset,18);
  return ctx.getImageData(0,0,canvas.width,canvas.height);
}
export function clusterBubble(count: number): ImageData {
  const canvas=document.createElement('canvas');canvas.width=84;canvas.height=84;
  const ctx=canvas.getContext('2d')!;ctx.scale(2,2);ctx.fillStyle='#e9f3ed';ctx.strokeStyle='#ffffff';ctx.lineWidth=3;
  ctx.beginPath();ctx.arc(21,21,19,0,2*Math.PI);ctx.fill();ctx.stroke();
  ctx.fillStyle='#27715a';ctx.font='bold 14px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(String(count),21,21);
  return ctx.getImageData(0,0,84,84);
}
