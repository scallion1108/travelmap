import type { RoutingPoint,RouteStrategy } from '@travelmap/shared-types';
export const routeStrategies:Record<RouteStrategy,{label:string;amap:string}>={recommended:{label:'推荐路线',amap:'32'},'less-tolls':{label:'少收费',amap:'36'},'avoid-highway':{label:'不走高速',amap:'35'},highway:{label:'高速优先',amap:'34'},'avoid-congestion':{label:'躲避拥堵',amap:'33'}};
export const MAX_ROUTE_POINTS=20;
/** Identity is geographic and ordered; renaming alone never incurs another route request. */
export function routeInputKey(points:RoutingPoint[],strategy:RouteStrategy){return JSON.stringify([strategy,points.map(p=>[p.id,p.coordinate.longitude,p.coordinate.latitude,p.coordinate.coordinateSystem])]);}
export function routeDistance(a:{longitude:number;latitude:number},b:{longitude:number;latitude:number}){
  const rad=Math.PI/180,h=Math.sin((a.latitude-b.latitude)*rad/2)**2+Math.cos(a.latitude*rad)*Math.cos(b.latitude*rad)*Math.sin((a.longitude-b.longitude)*rad/2)**2;
  return 12742000*Math.asin(Math.sqrt(Math.min(1,h)));
}
