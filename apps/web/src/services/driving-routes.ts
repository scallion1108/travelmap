import type { DrivingRoute,Place,RouteStrategy,RoutingPoint } from '@travelmap/shared-types';
import type { RouteProvider } from '@travelmap/map-core';
export interface DrivingProvider {calculate(points:RoutingPoint[],strategy:RouteStrategy,signal?:AbortSignal,dayId?:string):Promise<DrivingRoute>}
export class OnlineRouteProvider implements RouteProvider,DrivingProvider {
  async calculate(points:RoutingPoint[],strategy:RouteStrategy,signal?:AbortSignal,dayId?:string):Promise<DrivingRoute>{
    try{
      const response=await fetch('/api/routes/driving',{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({points,strategy,dayId}),signal:AbortSignal.any([AbortSignal.timeout(60000),...(signal?[signal]:[])])});
      const data=await response.json();if(!response.ok)throw new Error(data.error?.message||'路线规划失败，请重试。');
      return data as DrivingRoute;
    }catch(error){if(signal?.aborted)throw error;if(error instanceof Error&&error.name==='Error')throw error;throw new Error('路线服务连接失败或超时，请重试。');}
  }
  calculateDrivingRoute(points:[Place,Place],strategy:RouteStrategy){return this.calculate(points.map(p=>({id:p.id,name:p.name,coordinate:p.coordinate})),strategy);}
  calculateMultiStopRoute(points:Place[],strategy:RouteStrategy){return this.calculate(points.map(p=>({id:p.id,name:p.name,coordinate:p.coordinate})),strategy);}
}
