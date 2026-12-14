import {useMemo} from 'react';
import {routeDistance} from '../../../../packages/geo-utils/src/route-plan';
import {flightPlan} from '../services/flight-plan';
import {OnlineRouteProvider} from '../services/driving-routes';
import {onlinePlaces} from '../services/online-places';
import {tripPlaces} from '../services/trip-catalog';
import {roadPoints} from '../services/journey';
import {usePlacesStore} from './places-store';
import {createRouteStore} from './route-store';

const driving=new OnlineRouteProvider();
// Keep connections out of the daily POI sequence, road cache and trip numbering.
export const useFlightRoutes=createRouteStore({
  async calculate(points,strategy,signal,dayId){
    const index=dayId?.startsWith('pickup-')?0:1;
    const port=points[index],terminal=port.name.match(/T\d[A-Z]?$/)?.[0];
    const query=port.name+'航站楼';
    const candidates=await onlinePlaces.searchPlaces(query,signal).catch(()=>[]);
    if(signal?.aborted)throw new Error('接驳查询已取消');
    const match=candidates.find(p=>p.category==='transport'&&p.name.includes('航站楼')&&
      (!terminal||p.name.toUpperCase().includes(terminal))&&routeDistance(port.coordinate,p.coordinate)<9000);
    const actual=points.slice();
    if(match)actual[index]={...port,name:match.name,coordinate:match.coordinate};
    // The local cache key contains flight details. Only send the routing points.
    return driving.calculate(actual,strategy,signal,'airport-transfer');
  }
});

export function useFlightPlan(){
  const p=usePlacesStore();
  return useMemo(()=>{
    const places=p.flights.length?tripPlaces(p):[];
    const inputs=p.days.map(day=>({dayId:day.id,points:roadPoints(p,places,day.id)}));
    return flightPlan(p,inputs);
  },[p.days,p.stops,p.startDate,p.flights,p.customPlaces,p.onlinePlaces,p.snapshotPlaces,p.favorites]);
}
