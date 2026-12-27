import { tripPlaces } from '../../services/trip-catalog';
import { useEffect, useLayoutEffect, useRef, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import type { MapProvider } from '@travelmap/map-core';
import {useWorkspaceMap} from '../../services/workspace-map';
import { useMapStore } from '../../stores/map-store';
import { usePlacesStore } from '../../stores/places-store';
import { MapSelectionPopup } from '../PlaceDetail/MapSelectionPopup';
import { PlaceDetail } from '../PlaceDetail/PlaceDetail';
import { useRouteStore } from '../../stores/route-store';
import {useFlightPlan,useFlightRoutes} from '../../stores/flight-routes';
import { roadPoints } from '../../services/journey';
import { dayColor } from '../../services/trip-days';
import { routeInputKey } from '../../../../../packages/geo-utils/src/route-plan';
export function MapCanvas({retry,active}: {retry: number;active:boolean}) {
  const workspace=useWorkspaceMap();
  const element = useRef<HTMLDivElement>(null);
  const [popupRoot]=useState(()=>document.createElement('div'));
  const provider = useRef<MapProvider | null>(null);
  const pendingFit=useRef(false);
  const region = useMapStore(s => s.region);
  const regionRevision = useMapStore(s => s.regionRevision);
  const theme = useMapStore(s => s.theme);
  const p = usePlacesStore();
  const placePreview=p.tab==='favorites';
  const routing=useRouteStore();
  const places=useMemo(()=>tripPlaces(p),[p.customPlaces,p.onlinePlaces,p.snapshotPlaces,p.favorites]);
  const draggableId=!p.readOnly&&!placePreview&&!p.stops.some(t=>t.placeId===p.selectedId&&t.stay)
    ?p.customPlaces.find(v=>v.id===p.selectedId)?.id:undefined;
  const poiState=useMemo(()=>({places,draggableId,stops:placePreview?[]:p.stops,days:p.days,viewMode:p.routeViewMode,dayId:p.activeDayId,selectedId:p.selectedId,category:placePreview?'all' as const:p.category,favoritesOnly:placePreview,favorites:p.favorites}),[draggableId,placePreview,places,p.stops,p.days,p.routeViewMode,p.activeDayId,p.selectedId,p.category,p.tab,p.favorites]);
  useEffect(()=>{if(!placePreview)return;const points=places.filter(place=>p.favorites.includes(place.id)).map(place=>place.coordinate);if(!points.length)return;provider.current?.fitBounds([[Math.min(...points.map(p=>p.longitude))-.01,Math.min(...points.map(p=>p.latitude))-.01],[Math.max(...points.map(p=>p.longitude))+.01,Math.max(...points.map(p=>p.latitude))+.01]]);},[placePreview,p.favorites]);
  const dayInputs=p.days.map(day=>({dayId:day.id,points:roadPoints(p,places,day.id)}));
  const routeKey=JSON.stringify([routing.hydrationRevision,p.tripId,p.activeDayId,dayInputs.map(d=>[d.dayId,routeInputKey(d.points,routing.strategy)])]);
  useEffect(()=>useRouteStore.getState().syncTrip(p.tripId,dayInputs,p.activeDayId),[routeKey]);
  const selectedDayId=p.routeViewMode==='overview'?null:p.activeDayId;
  const flightPlan=useFlightPlan(),connections=useFlightRoutes(s=>s.dailyRoutes);
  const transferKey=JSON.stringify([p.tripId,routing.strategy,flightPlan.links.map(l=>[l.dayId,routeInputKey(l.points,routing.strategy)])]);
  useEffect(()=>{
    useFlightRoutes.setState({strategy:routing.strategy});
    useFlightRoutes.getState().syncTrip(p.tripId,flightPlan.links,'connections');
  },[transferKey]);
  const flightView=useMemo(()=>({
    selected:selectedDayId,legs:placePreview?[]:flightPlan.legs,
    transfers:placePreview?[]:flightPlan.links.flatMap(link=>{
      const result=connections[link.dayId];
      if(result?.status!=='ready'||result.inputKey!==routeInputKey(link.points,routing.strategy))return [];
      return result.route?.segments.filter(s=>s.status==='ready'&&s.geometry.length>1).map(s=>({dayId:link.dateId,geometry:s.geometry}))??[];
    })
  }),[flightPlan,selectedDayId,placePreview,connections,routing.strategy]);
  const routeView=useMemo(()=>({selectedDayId,entries:p.days.map((day,i)=>({dayId:day.id,color:dayColor(day,i),route:routing.dailyRoutes[day.id]?.route??null,stale:routing.dailyRoutes[day.id]?.status!=='ready'}))}),[p.days,selectedDayId,routing.dailyRoutes]);
  useLayoutEffect(()=>{
    if(!active||!element.current)return;
    const state=useMapStore.getState();
    try {
      const {fresh}=workspace.enter(element.current,'plan',{retry});
      provider.current=workspace.provider;
      if(fresh&&state.regionRevision>0)workspace.provider.showRegionBoundary(state.region);
    } catch {state.setStatus('error','无法初始化地图。请启用浏览器硬件加速并检查 WebGL 支持。');}
    return ()=>{provider.current=null;workspace.leave('plan');};
  },[active,workspace,retry]);
  useEffect(() => {
    if (regionRevision > 0) provider.current?.showRegionBoundary(region);
  }, [region, regionRevision]);
  useEffect(() => provider.current?.setMapStyle(theme), [theme]);
  useEffect(()=>provider.current?.updatePlaces(poiState),[poiState,active,retry]);
  useEffect(()=>{const place=places.find(x=>x.id===p.focusId);if(place)provider.current?.flyTo({center:place.coordinate,zoom:10.5,bearing:0,pitch:0});},[p.focusId,p.focusRevision]);
  const currentPlace=places.find(place=>place.id===p.selectedId);
  const selection=p.temporarySelection?.coordinate;
  const point=selection??(currentPlace?.source==='user'?currentPlace.coordinate:null);
  const mode=selection?'selection':'custom';
  useLayoutEffect(()=>provider.current?.setPointPopup(point,popupRoot,mode),[point,mode,popupRoot,active,retry]);
  useEffect(()=>provider.current?.setDailyRoutes(routeView),[routeView,active,retry]);
  useEffect(()=>{if(active)workspace.provider.setFlights(flightView);},[flightView,active,retry,workspace]);
  useEffect(()=>{if(p.flights.length&&!placePreview)pendingFit.current=true;},[p.flights,p.startDate]);
  useEffect(()=>{if(p.viewRevision>0)pendingFit.current=true;},[p.viewRevision,p.tripId]);
  useEffect(()=>{
    if(!pendingFit.current||!active)return;
    const days=Object.entries(routing.dailyRoutes).filter(([id])=>!selectedDayId||id===selectedDayId);
    if(!days.length||days.some(([,day])=>day.status==='loading'))return;
    provider.current?.fitRoutes(selectedDayId);pendingFit.current=false;
  },[routeView,p.viewRevision,active,p.flights,p.startDate]);
  useEffect(()=>{if(routing.focusRevision>0)provider.current?.fitRoutes(selectedDayId);},[routing.focusRevision]);
  const card=selection?<MapSelectionPopup key={`${selection.longitude},${selection.latitude}`} point={selection}/>:
    currentPlace&&<PlaceDetail key={currentPlace.id} place={currentPlace}/>;
  return <>
    <div className="map-canvas" ref={element} onPointerDown={()=>{pendingFit.current=false;}} onWheel={()=>{pendingFit.current=false;}} aria-label="川滇藏交互式地图"/>
    {point?createPortal(card,popupRoot):card}
  </>;
}
