import type { Coordinate, Place, ReverseGeocodeResult } from '@travelmap/shared-types';
import type { PlaceProvider } from '@travelmap/map-core';
export class PlaceApiError extends Error {code:string;constructor(message:string,code='NETWORK'){super(message);this.code=code;}}
async function request<T>(path:string,signal?:AbortSignal):Promise<T>{
  try{
    const response=await fetch(path,{signal:AbortSignal.any([AbortSignal.timeout(25000),...(signal?[signal]:[])]),headers:{Accept:'application/json'}});
    const data=await response.json();if(!response.ok)throw new PlaceApiError(data.error?.message||'地点查询失败，请重试。',data.error?.code);
    return data as T;
  }catch(error){if(signal?.aborted)throw error;if(error instanceof PlaceApiError)throw error;throw new PlaceApiError('地点服务连接失败，请稍后重试。');}
}
export class OnlinePlaceProvider implements PlaceProvider {
  private cache=new Map<string,{expires:number;places:Place[]}>();
  status(signal?:AbortSignal){return request<{configured:boolean;provider:'amap'}>('/api/places/status',signal);}
  async searchPlaces(query:string,signal?:AbortSignal){
    query=query.trim();const cached=this.cache.get(query);if(cached&&cached.expires>Date.now())return cached.places;
    const {places}=await request<{places:Place[]}>(`/api/places/search?q=${encodeURIComponent(query)}`,signal);
    if(this.cache.size>=30)this.cache.delete(this.cache.keys().next().value!);
    this.cache.set(query,{expires:Date.now()+30000,places});return places;
  }
  async getPlaceDetail(id:string,signal?:AbortSignal){return (await request<{place:Place}>(`/api/places/${encodeURIComponent(id)}`,signal)).place;}
  async hotels(point:Coordinate<'WGS84'>,signal?:AbortSignal){
    const params=new URLSearchParams({longitude:String(point.longitude),latitude:String(point.latitude),coordinateSystem:'WGS84'});
    return (await request<{places:Place[]}>('/api/places/hotels?'+params,signal)).places;
  }
  reverseGeocode(point:Coordinate<'WGS84'>,signal?:AbortSignal){
    const params=new URLSearchParams({longitude:String(point.longitude),latitude:String(point.latitude),coordinateSystem:point.coordinateSystem});
    return request<ReverseGeocodeResult>(`/api/places/reverse?${params}`,signal);
  }
}
export const onlinePlaces=new OnlinePlaceProvider();
