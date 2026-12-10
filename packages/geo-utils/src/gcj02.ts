import type { Coordinate } from '@travelmap/shared-types';

/** Approximate GCJ model, adapted from wandergis/coordtransform (MIT).
 * See docs/licenses/coordtransform.txt. Never use as survey-grade conversion.
 * The bounding box is a computational guard, not a national boundary polygon.
 * Incoming Amap POIs are restricted to the domestic service by the adapter.
 */
function valid(p:Coordinate,system:string){
  if(p.coordinateSystem!==system||!Number.isFinite(p.longitude)||!Number.isFinite(p.latitude)||Math.abs(p.longitude)>180||Math.abs(p.latitude)>90)throw new Error('坐标类型或范围无效');
}
export function inGcjBounds(lng:number,lat:number){return lng>=72.004&&lng<=137.8347&&lat>=0.8293&&lat<=55.8271;}
function offset(lng:number,lat:number){
  const x=lng-105,y=lat-35,pi=Math.PI;
  const common=(20*Math.sin(6*x*pi)+20*Math.sin(2*x*pi))*2/3;
  let dy=-100+2*x+3*y+.2*y*y+.1*x*y+.2*Math.sqrt(Math.abs(x))+common;
  dy+=(20*Math.sin(y*pi)+40*Math.sin(y/3*pi))*2/3+(160*Math.sin(y/12*pi)+320*Math.sin(y*pi/30))*2/3;
  let dx=300+x+2*y+.1*x*x+.1*x*y+.1*Math.sqrt(Math.abs(x))+common;
  dx+=(20*Math.sin(x*pi)+40*Math.sin(x/3*pi))*2/3+(150*Math.sin(x/12*pi)+300*Math.sin(x/30*pi))*2/3;
  const rad=lat*pi/180,magic=1-.00669342162296594323*Math.sin(rad)**2,root=Math.sqrt(magic),a=6378245;
  return [dx*180/(a/root*Math.cos(rad)*pi),dy*180/(a*(1-.00669342162296594323)/(magic*root)*pi)];
}
export function wgs84ToGcj02Approx(point:Coordinate<'WGS84'>):Coordinate<'GCJ-02'>{
  valid(point,'WGS84');const {longitude:x,latitude:y}=point;
  const [dx,dy]=inGcjBounds(x,y)?offset(x,y):[0,0];
  return {longitude:x+dx,latitude:y+dy,coordinateSystem:'GCJ-02'};
}
export function gcj02ToWgs84Approx(point:Coordinate<'GCJ-02'>):Coordinate<'WGS84'>{
  valid(point,'GCJ-02');const {longitude:x,latitude:y}=point;
  let lng=x,lat=y;
  if(inGcjBounds(x,y))for(let i=0;i<10;i++){
    const [dx,dy]=offset(lng,lat),ex=lng+dx-x,ey=lat+dy-y;
    lng-=ex;lat-=ey;if(Math.max(Math.abs(ex),Math.abs(ey))<1e-9)break;
  }
  return {longitude:lng,latitude:lat,coordinateSystem:'WGS84'};
}
